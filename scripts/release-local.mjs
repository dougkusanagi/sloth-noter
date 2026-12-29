import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeLatestJson } from './merge-latest-json.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')
const skipAndroid = args.has('--skip-android')

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const tag = `v${version}`

const platformMap = {
  linux: {
    localBundle: 'appimage',
    bundleDir: path.join(root, 'src-tauri', 'target', 'release', 'bundle', 'appimage'),
    assetExt: '.AppImage',
    updaterPlatform: 'linux-x86_64',
    remoteTarget: 'windows',
  },
  win32: {
    localBundle: 'nsis',
    bundleDir: path.join(root, 'src-tauri', 'target', 'release', 'bundle', 'nsis'),
    assetExt: '-setup.exe',
    updaterPlatform: 'windows-x86_64',
    remoteTarget: 'linux',
  },
}

const config = platformMap[process.platform]
if (!config) {
  console.error(`Plataforma não suportada para release local: ${process.platform}`)
  process.exit(1)
}

function run(cmd, cmdArgs, options = {}) {
  const result = spawnSync(cmd, cmdArgs, {
    cwd: root,
    stdio: options.capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    env: options.env ?? process.env,
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    if (options.allowFailure) return result
    const stderr = result.stderr?.trim()
    throw new Error(`Falha ao executar "${cmd} ${cmdArgs.join(' ')}"${stderr ? `: ${stderr}` : ''}`)
  }
  return result
}

function resolveRepoSlug() {
  const out = run('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], {
    capture: true,
  })
  return out.stdout.trim()
}

async function findDesktopArtifacts() {
  const entries = await readdir(config.bundleDir)
  const asset = entries.find(
    (name) => name.includes(version) && name.endsWith(config.assetExt) && !name.endsWith('.sig'),
  )
  if (!asset) {
    throw new Error(
      `Artefato ${config.assetExt} da versão ${version} não encontrado em ${config.bundleDir}`,
    )
  }
  const sig = `${asset}.sig`
  if (!entries.includes(sig)) {
    throw new Error(
      `Assinatura ${sig} não encontrada. Defina TAURI_SIGNING_PRIVATE_KEY antes de rodar release:local.`,
    )
  }
  return {
    assetPath: path.join(config.bundleDir, asset),
    sigPath: path.join(config.bundleDir, sig),
    assetName: asset,
  }
}

console.log(`Release híbrida ${tag}`)
console.log(
  `- Local (${process.platform}): desktop (${config.localBundle})${skipAndroid ? '' : ' + Android ARM64 APK'}`,
)
console.log(`- Remoto (GitHub Actions): ${config.remoteTarget}`)

if (dryRun) {
  console.log('\n[dry-run] Passos que seriam executados:')
  console.log(`1. bun run version:check ${tag}`)
  console.log(
    `2. bun run tauri build --config src-tauri/tauri.updater.conf.json --bundles ${config.localBundle}`,
  )
  if (!skipAndroid) console.log('3. bun run android:build + sha256sum do APK')
  console.log(
    `4. Criar/atualizar tag ${tag} e release no GitHub com artefatos locais + latest.json`,
  )
  console.log(
    `5. gh workflow run release.yml --ref ${tag} -f tag=${tag} -f target=${config.remoteTarget}`,
  )
  process.exit(0)
}

const homeDir = process.env.HOME || process.env.USERPROFILE || ''
const defaultKeyCandidates = [
  path.join(root, '.credenciais', 'updater.key'),
  homeDir && path.join(homeDir, 'sloth-note-credenciais', 'updater.key'),
  homeDir && path.join(homeDir, '.tauri', 'updater.key'),
].filter(Boolean)

if (!process.env.TAURI_SIGNING_PRIVATE_KEY) {
  const foundKey = defaultKeyCandidates.find((candidate) => existsSync(candidate))
  if (foundKey) {
    process.env.TAURI_SIGNING_PRIVATE_KEY = (await readFile(foundKey, 'utf8')).trim()
    process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ??= ''
    console.log(`Chave do atualizador carregada de: ${foundKey}`)
  }
}

if (!process.env.TAURI_SIGNING_PRIVATE_KEY) {
  console.error(
    'Erro: defina TAURI_SIGNING_PRIVATE_KEY (ou salve a chave em .credenciais/updater.key) para assinar o artefato do atualizador.',
  )
  process.exit(1)
}

run('bun', ['run', 'version:check', tag])

console.log(`\nCompilando desktop local (${config.localBundle})...`)
run('bun', [
  'run',
  'tauri',
  'build',
  '--config',
  'src-tauri/tauri.updater.conf.json',
  '--bundles',
  config.localBundle,
])

const { assetPath, sigPath, assetName } = await findDesktopArtifacts()
const uploadFiles = [assetPath, sigPath]

if (!skipAndroid) {
  console.log('\nCompilando APK Android ARM64 local...')
  run('bun', ['run', 'android:build'])
  const apkName = `sloth-note-${version}-android-arm64.apk`
  const apkPath = path.join(
    root,
    'src-tauri',
    'gen',
    'android',
    'app',
    'build',
    'outputs',
    'apk',
    apkName,
  )
  if (!existsSync(apkPath)) {
    throw new Error(`APK esperado não encontrado em ${apkPath}`)
  }
  const sha = createHash('sha256')
    .update(await readFile(apkPath))
    .digest('hex')
  const shaPath = `${apkPath}.sha256`
  await writeFile(shaPath, `${sha}  ${apkName}\n`, 'utf8')
  uploadFiles.push(apkPath, shaPath)
}

// Garante tag local e remota
const tagCheck = run('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`], {
  capture: true,
  allowFailure: true,
})
if (tagCheck.status !== 0) {
  run('git', ['tag', '-a', tag, '-m', `Release ${tag}`])
}
run('git', ['push', 'origin', 'HEAD', tag])

const repo = resolveRepoSlug()
const changelogFile = path.join(root, 'changelog', `${version}.md`)
const releaseCheck = run('gh', ['release', 'view', tag], { capture: true, allowFailure: true })
if (releaseCheck.status !== 0) {
  const createArgs = ['release', 'create', tag, '--latest=false', '--title', `Sloth Note ${tag}`]
  if (existsSync(changelogFile)) {
    createArgs.push('--notes-file', changelogFile)
  } else {
    createArgs.push('--generate-notes')
  }
  run('gh', createArgs)
}

// Envia os artefatos primeiro para obter a URL exata gerada pelo GitHub (espaços viram '.')
console.log('\nEnviando artefatos locais para a release no GitHub...')
run('gh', ['release', 'upload', tag, ...uploadFiles, '--clobber'])

const assetsOut = run('gh', ['release', 'view', tag, '--json', 'assets'], { capture: true })
const { assets = [] } = JSON.parse(assetsOut.stdout)
const expectedName = assetName.replace(/\s+/g, '.')
const uploadedAsset =
  assets.find((item) => item.name === expectedName) ||
  assets.find((item) => item.name === assetName) ||
  assets.find((item) => item.name.includes(version) && item.name.endsWith(config.assetExt))
const downloadUrl =
  uploadedAsset?.url ||
  `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(expectedName)}`

// Mescla latest.json com qualquer plataforma já existente na release
const workDir = await mkdtemp(path.join(tmpdir(), 'sloth-release-'))
try {
  const existingLatestPath = path.join(workDir, 'existing-latest.json')
  const dl = run(
    'gh',
    ['release', 'download', tag, '-p', 'latest.json', '-O', existingLatestPath],
    { capture: true, allowFailure: true },
  )
  const existing =
    dl.status === 0 && existsSync(existingLatestPath)
      ? JSON.parse(await readFile(existingLatestPath, 'utf8'))
      : null

  const signature = await readFile(sigPath, 'utf8')
  const notes = existsSync(changelogFile) ? (await readFile(changelogFile, 'utf8')).trim() : ''
  const latest = mergeLatestJson(existing, {
    version,
    notes,
    platform: config.updaterPlatform,
    url: downloadUrl,
    signature,
  })
  const latestPath = path.join(workDir, 'latest.json')
  await writeFile(latestPath, `${JSON.stringify(latest, null, 2)}\n`, 'utf8')

  run('gh', ['release', 'upload', tag, latestPath, '--clobber'])
} finally {
  await rm(workDir, { recursive: true, force: true })
}

console.log(`\nDisparando build remoto no GitHub Actions apenas para: ${config.remoteTarget}...`)
run('gh', [
  'workflow',
  'run',
  'release.yml',
  '--ref',
  tag,
  '-f',
  `tag=${tag}`,
  '-f',
  `target=${config.remoteTarget}`,
])

console.log(
  `\nPronto! Acompanhe o build de ${config.remoteTarget} com: gh run list --workflow release.yml --limit 3`,
)
