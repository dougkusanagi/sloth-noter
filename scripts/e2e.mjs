// `bun run e2e`          every E2E test (or the files given), without recording: 40% faster
// `bun run e2e:afetados` only the tests that used something changed since they last passed
//
// The second one records the functions, messages, CSS rules and files every test used. A test that passed
// stays valid while all of them are in the current bundle with the same content.
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { rolldown } from 'rolldown'
import { hash, readBundle, usedPieces } from '../e2e/impact/pieces.js'

const root = resolve(import.meta.dirname, '..')
process.chdir(root)
const cache = 'node_modules/.cache/sloth-e2e'
const mapFile = join(cache, 'impact.json')
const record = join(cache, `record-${process.pid}`)
const args = process.argv.slice(2)
const affected = args[0] === '--affected'
const list = args.includes('--dry-run')
const extra = args.filter((arg) => !['--affected', '--dry-run'].includes(arg))
const whole = !extra.some(
  (arg) => !arg.startsWith('-') || /^--(grep|project|last-failed|only-changed)/.test(arg),
)

function run(command, options = {}) {
  const [name, ...rest] = command
  return spawnSync(name, rest, { stdio: 'inherit', shell: false, ...options }).status ?? 1
}
const playwright = ['node', 'node_modules/@playwright/test/cli.js', 'test']

/**
 * What each spec runs in Node: the spec with only the parts it uses of the modules it imports, and
 * the files it reads. So a new interface text does not touch a spec that imports `STORAGE_KEY`.
 */
const sourceKeys = new Map()
const sourceKey = (file) => sourceKeys.get(file)
async function readSources(files) {
  await Promise.all(
    [...new Set(files)].map(async (file) => {
      const read = new Set()
      const bundle = await rolldown({
        input: file,
        platform: 'node',
        // Packages, and the addresses a scenario imports inside the page.
        external: (id) => /^\/(src|node_modules)\//.test(id) || !/^[./]|^[a-z]:|^\0/i.test(id),
        moduleTypes: { '.css': 'empty', '.md': 'text', '.png': 'empty', '.svg': 'empty' },
        logLevel: 'silent',
        plugins: [
          {
            name: 'files-read',
            transform(code, id) {
              if (id.startsWith('\0')) return
              for (const [, name] of code.matchAll(/['"]([^'"\n]+\.\w+)['"]/g))
                for (const path of [resolve(dirname(id), name), resolve(root, name)])
                  if (
                    !/\.(m?js|jsx)$/.test(path) &&
                    statSync(path, { throwIfNoEntry: false })?.isFile()
                  )
                    read.add(path)
            },
          },
        ],
      })
      const { output } = await bundle.generate({ format: 'esm', codeSplitting: false })
      await bundle.close()
      const parts = [output.map(({ code }) => code ?? '').join()]
      for (const path of [...read].sort()) parts.push(relative(root, path), readFileSync(path))
      sourceKeys.set(file, `node:${hash(parts.join())}`)
    }),
  )
}

/** What every test depends on without using it: how the suite, the bundle and the packages are set. */
function setupKey() {
  const { dependencies, devDependencies } = JSON.parse(readFileSync('package.json', 'utf8'))
  const files = ['playwright.config.js', 'vite.e2e.config.js', 'bun.lock', 'scripts/e2e.mjs']
  files.push(...readdirSync('e2e/impact').map((name) => `e2e/impact/${name}`))
  return `setup:${hash(
    [JSON.stringify([dependencies, devDependencies]), ...files.map((f) => readFileSync(f))].join(),
  )}`
}

function allTests() {
  const { stdout, status } = spawnSync(
    playwright[0],
    [...playwright.slice(1), '--list', '--reporter=json'],
    {
      encoding: 'utf8',
      maxBuffer: 1e9,
    },
  )
  if (status) throw new Error(stdout)
  const tests = []
  const visit = (suite, titles) => {
    for (const spec of suite.specs ?? [])
      for (const { projectName } of spec.tests)
        tests.push({
          id: spec.id,
          file: resolve('e2e', spec.file),
          line: [`[${projectName}]`, spec.file, ...titles, spec.title].join(' › '),
        })
    for (const inner of suite.suites ?? []) visit(inner, [...titles, inner.title])
  }
  for (const file of JSON.parse(stdout).suites) visit(file, [])
  return tests
}

function readMap() {
  try {
    const { keys, tests, ...rest } = JSON.parse(readFileSync(mapFile, 'utf8'))
    return {
      ...rest,
      tests: new Map(Object.entries(tests).map(([id, used]) => [id, used.map((i) => keys[i])])),
    }
  } catch {
    return { tests: new Map(), rules: [], messages: [] }
  }
}
function writeMap({ tests, ...rest }) {
  const keys = new Map()
  const index = (key) => keys.get(key) ?? (keys.set(key, keys.size), keys.size - 1)
  const packed = Object.fromEntries([...tests].map(([id, used]) => [id, used.map(index)]))
  writeFileSync(mapFile, JSON.stringify({ ...rest, tests: packed, keys: [...keys.keys()] }))
}

function currentKeys(bundle, tests) {
  const keys = new Set([setupKey(), ...tests.map(({ file }) => sourceKey(file))])
  for (const piece of bundle.all) keys.add(piece.key)
  for (const [path, script] of bundle.scripts) keys.add(`whole:${path}:${hash(script.code)}`)
  for (const sheet of bundle.styles.values()) {
    for (const key of sheet.everyone) keys.add(key)
    for (const rule of sheet.rules) for (const key of [rule.key, ...rule.keyframes]) keys.add(key)
  }
  for (const key of bundle.files.values()) keys.add(key)
  return keys
}
const ruleIds = (bundle) => [
  ...new Set([...bundle.styles.values()].flatMap(({ rules }) => rules.map(({ id }) => id))),
]
const messageKeys = (bundle) => bundle.all.filter((p) => p.message).map((p) => p.key)

/** Tests to run and why. Something new in the bundle has no record: it goes by who names it. */
function select(bundle, tests, map) {
  const current = currentKeys(bundle, tests)
  const setup = setupKey()
  const chosen = new Map()
  const reasons = new Map()
  const choose = (test, reason) => {
    if (!chosen.has(test.id)) chosen.set(test.id, test)
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1)
  }
  for (const test of tests) {
    const used = map.tests.get(test.id)
    if (!used) choose(test, 'sem registro de quando passou')
    else if (!used.includes(setup)) choose(test, 'mudou a configuração dos testes')
    else if (!used.includes(sourceKey(test.file)))
      choose(test, 'mudou o teste ou algo que ele importa')
    else {
      const gone = used.find((key) => !current.has(key))
      if (gone) choose(test, gone.replace(/:[^:]*$/, ''))
    }
  }

  const byKey = new Map()
  for (const [id, used] of map.tests)
    for (const key of used) (byKey.get(key) ?? byKey.set(key, new Set()).get(key)).add(id)
  const users = (keys) => new Set(keys.flatMap((key) => [...(byKey.get(key) ?? [])]))
  const chooseAll = (ids, reason) => {
    for (const test of tests)
      if ((!ids || ids.has(test.id)) && !chosen.has(test.id)) choose(test, reason)
  }

  if (chosen.size === tests.length) return { chosen: tests, reasons }

  // Who names each word or message, to look up what is new.
  const byWord = new Map()
  const byMessage = new Map()
  const note = (index, name, key) =>
    (index.get(name) ?? index.set(name, new Set()).get(name)).add(key)
  for (const piece of bundle.all) {
    for (const word of bundle.wordsOf(piece)) note(byWord, word, piece.key)
    for (const message of bundle.names(piece)) note(byMessage, message, piece.key)
  }
  const known = new Set(map.rules)
  const ruleKeys = [...bundle.styles.values()].flatMap(({ rules }) => rules)
  for (const rule of ruleKeys)
    for (const name of rule.selectors.flat()) if (byWord.has(name)) byWord.get(name).add(rule.key)
  for (const rule of ruleKeys) {
    if (known.has(rule.id)) continue
    for (const names of rule.selectors) {
      // An element must have every class of the selector: the rarest one is enough.
      const options = names
        .filter((name) => byWord.has(name))
        .map((name) => users([...byWord.get(name)]))
      const smallest = options.sort((a, b) => a.size - b.size)[0]
      chooseAll(smallest, `regra nova ${rule.id}`)
    }
  }
  const knownMessages = new Set(map.messages.map((key) => key.replace(/:[^:]*$/, '')))
  for (const piece of bundle.all) {
    if (!piece.message || knownMessages.has(piece.key.replace(/:[^:]*$/, ''))) continue
    const by = byMessage.has(piece.message) ? users([...byMessage.get(piece.message)]) : null
    chooseAll(by, `texto novo ${piece.message}`)
  }
  return { chosen: [...chosen.values()], reasons }
}

mkdirSync(cache, { recursive: true })
process.env.SLOTH_E2E_PORT ??= String(await (await import('../e2e/impact/port.js')).freePort())
const bundleFolder = join(cache, process.env.SLOTH_E2E_PORT)
const build = run(['bunx', 'vite', 'build', '-c', 'vite.e2e.config.js', '--logLevel', 'warn'])
if (build) process.exit(build)
process.env.SLOTH_E2E_BUILT = '1'

const command = [...playwright, ...extra]
if (whole) process.env.SLOTH_E2E_ALL = '1'
if (!affected) process.exit(run(command))

const bundle = readBundle(bundleFolder)
const tests = allTests()
await readSources(tests.map(({ file }) => file))
const map = readMap()
const { chosen, reasons } = select(bundle, tests, map)
console.log(`${chosen.length} de ${tests.length} testes afetados.`)
for (const [reason, count] of [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 8))
  console.log(`  ${count} · ${reason}`)
if (list || !chosen.length) process.exit(0)
if (chosen.length < tests.length) {
  const file = join(cache, `tests-${process.pid}.txt`)
  writeFileSync(file, chosen.map(({ line }) => line).join('\n'))
  command.push('--test-list', file)
  process.on('exit', () => rmSync(file, { force: true }))
}
process.env.SLOTH_E2E_RECORD = resolve(record)
const status = run(command)

// Only what passed is recorded. Tests that failed or did not run keep nothing new.
if (existsSync(join(record, 'passed.json'))) {
  const passed = new Set(JSON.parse(readFileSync(join(record, 'passed.json'), 'utf8')))
  const used = new Map()
  for (const name of readdirSync(record)) {
    if (name === 'passed.json') continue
    const entry = JSON.parse(readFileSync(join(record, name), 'utf8'))
    if (!passed.has(entry.id)) continue
    if (!entry.complete) passed.delete(entry.id)
    const keys = used.get(entry.id) ?? used.set(entry.id, new Set()).get(entry.id)
    for (const key of usedPieces(bundle, entry)) keys.add(key)
  }
  const setup = setupKey()
  const ids = new Set(tests.map(({ id }) => id))
  for (const id of map.tests.keys()) if (!ids.has(id)) map.tests.delete(id)
  for (const test of tests)
    // A test without any record opened no page: it depends on its own code only.
    if (passed.has(test.id))
      map.tests.set(test.id, [setup, sourceKey(test.file), ...(used.get(test.id) ?? [])])
  // New rules and messages are settled once everything they could reach has passed.
  if (!status && whole) {
    map.rules = ruleIds(bundle)
    map.messages = messageKeys(bundle)
  }
  writeMap(map)
}
rmSync(record, { recursive: true, force: true })
process.exit(status)
