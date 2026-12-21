import { spawn, spawnSync } from 'node:child_process'
import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const android = path.join(root, 'src-tauri', 'gen', 'android')
const version = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version
const isDebug = process.argv.includes('--debug')
async function exportApk(source) {
  const fileName = isDebug
    ? `sloth-note-${version}-android-arm64-debug.apk`
    : `sloth-note-${version}-android-arm64.apk`
  const destination = path.join(android, 'app', 'build', 'outputs', 'apk', fileName)
  await copyFile(source, destination)
  console.log(`APK: ${destination}`)
  const downloads = path.join(process.env.HOME || process.env.USERPROFILE || '', 'Downloads')
  if (downloads && existsSync(downloads)) {
    const dlDest = path.join(downloads, fileName)
    await copyFile(source, dlDest)
    console.log(`Downloads: ${dlDest}`)
  }
}
const env = { ...process.env, VITE_TARGET: 'mobile' }
// Android devices with 16 KB pages require ELF segments aligned to 16 KB.
env.CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS = [
  env.CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS,
  '-C link-arg=-Wl,-z,max-page-size=16384',
]
  .filter(Boolean)
  .join(' ')
if (process.platform === 'win32') {
  env.PATH = `${path.join(env.USERPROFILE, '.cargo', 'bin')};${env.PATH}`
  env.ANDROID_HOME ||= path.join(env.LOCALAPPDATA, 'Android', 'Sdk')
  // Gradle 8 requires a supported JDK; recent Android Studio versions ship JDK 25.
  const microsoft = path.join(env.ProgramFiles, 'Microsoft')
  const jdks = existsSync(microsoft) ? await readdir(microsoft) : []
  const jdk = jdks.find((name) => name.startsWith('jdk-21.'))
  env.JAVA_HOME ||= jdk
    ? path.join(microsoft, jdk)
    : path.join(env.ProgramFiles, 'Android', 'Android Studio', 'jbr')
}

// Chave própria do APK de release, guardada fora do repositório: o P12 e o password.txt
// ao lado. Uma variável ANDROID_KEYSTORE_PATH no ambiente (CI) tem precedência.
const signingFolder = path.join(
  process.env.HOME || process.env.USERPROFILE || '',
  '.sloth-note',
  'android',
)
const signingKey = path.join(signingFolder, 'sloth-note.p12')
const signingPassword = path.join(signingFolder, 'password.txt')
// Um APK de outra chave não substitui o que está instalado no celular.
const signingFingerprint = 'ae02cc2e7be59a2f192ef8a379ed43d072b172a318f2af3f5fec26250b313974'

/** Impressão digital SHA-256 do certificado, ou null quando a chave não abre com a senha. */
function readFingerprint(password) {
  const keytool = env.JAVA_HOME
    ? path.join(env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool')
    : 'keytool'
  const result = spawnSync(
    keytool,
    [
      '-list',
      '-v',
      '-keystore',
      signingKey,
      '-storetype',
      'PKCS12',
      '-storepass:env',
      'SLOTH_SIGNING_PASSWORD',
    ],
    { encoding: 'utf8', env: { ...process.env, SLOTH_SIGNING_PASSWORD: password } },
  )
  const found = result.status === 0 ? result.stdout.match(/SHA256:\s*([0-9A-F:]+)/)?.[1] : null
  return found ? found.replaceAll(':', '').toLowerCase() : null
}

async function configureSigning() {
  if (isDebug || env.ANDROID_KEYSTORE_PATH) return
  if (!existsSync(signingKey)) {
    console.warn(`Sem ${signingKey}: o APK usa a chave de depuração desta máquina.`)
    return
  }
  const password = (await readFile(signingPassword, 'utf8').catch(() => '')).trim()
  if (!password) {
    console.error(
      `Falta a senha da chave própria em ${signingPassword} (uma linha, UTF-8 sem BOM).`,
    )
    process.exit(1)
  }
  if (readFingerprint(password) !== signingFingerprint) {
    console.error(
      `${signingKey} não abriu com a senha de ${signingPassword} ou não é a chave esperada (${signingFingerprint}).`,
    )
    process.exit(1)
  }
  env.ANDROID_KEYSTORE_PATH = signingKey
  env.ANDROID_KEYSTORE_PASSWORD = password
  env.ANDROID_KEY_ALIAS = 'sloth-note'
  env.ANDROID_KEY_PASSWORD = password
  console.log(`Assinando o APK com a chave própria do projeto (${signingFingerprint}).`)
}

await configureSigning()

async function run(command, args, cwd = root) {
  let output = ''
  const child = spawn(command, args, { cwd, env, stdio: ['inherit', 'pipe', 'pipe'] })
  for (const [stream, destination] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ]) {
    stream.on('data', (chunk) => {
      output += chunk.toString()
      destination.write(chunk)
    })
  }
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
  return { code, output }
}

const tauriArgs = ['tauri', 'android', 'build', '--target', 'aarch64', '--apk', '--ci']
if (isDebug) tauriArgs.push('--debug')
const result = await run('bun', tauriArgs)
if (result.code === 0) {
  const apkDir = path.join(
    android,
    'app',
    'build',
    'outputs',
    'apk',
    'universal',
    isDebug ? 'debug' : 'release',
  )
  const candidates = isDebug
    ? ['app-universal-debug.apk']
    : ['app-universal-release.apk', 'app-universal-release-unsigned.apk']
  const found = candidates.map((name) => path.join(apkDir, name)).find((p) => existsSync(p))
  if (!found) {
    console.error(`APK não encontrado em ${apkDir}`)
    process.exit(1)
  }
  await exportApk(found)
  process.exit(0)
}
if (
  process.platform !== 'win32' ||
  !result.output.includes('Creation symbolic link is not allowed')
) {
  process.exit(result.code || 1)
}

// Tauri has already compiled the library. Copy it and package it without repeating
// the Rust task when Windows Developer Mode is unavailable.
const jni = path.join(android, 'app', 'src', 'main', 'jniLibs', 'arm64-v8a')
const profile = isDebug ? 'debug' : 'release'
const variant = isDebug ? 'Debug' : 'Release'
await mkdir(jni, { recursive: true })
await copyFile(
  path.join(root, 'src-tauri', 'target', 'aarch64-linux-android', profile, 'libsloth_note_lib.so'),
  path.join(jni, 'libsloth_note_lib.so'),
)
const packaged = await run(
  env.ComSpec || 'cmd.exe',
  [
    '/d',
    '/c',
    `.\\gradlew.bat assembleArm64${variant} -x rustBuildArm64${variant} --console=plain`,
  ],
  android,
)
if (packaged.code !== 0) process.exit(packaged.code || 1)
await exportApk(
  path.join(
    android,
    'app',
    'build',
    'outputs',
    'apk',
    'arm64',
    profile,
    `app-arm64-${profile}.apk`,
  ),
)
