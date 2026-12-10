import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Merges one platform entry into a Tauri updater `latest.json` payload,
 * preserving existing platforms (e.g. local Linux + GitHub Actions Windows).
 */
export function mergeLatestJson(existing, { version, notes, pubDate, platform, url, signature }) {
  const base =
    existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}
  const platforms =
    base.platforms && typeof base.platforms === 'object' && !Array.isArray(base.platforms)
      ? { ...base.platforms }
      : {}

  platforms[platform] = { signature: signature.trim(), url }

  return {
    version,
    notes: notes ?? base.notes ?? '',
    pub_date: pubDate ?? base.pub_date ?? new Date().toISOString(),
    platforms,
  }
}

async function main() {
  const args = process.argv.slice(2)
  const get = (flag) => {
    const idx = args.indexOf(flag)
    return idx >= 0 ? args[idx + 1] : undefined
  }

  const outPath = get('--out')
  const existingPath = get('--existing')
  const version = get('--version')
  const platform = get('--platform')
  const url = get('--url')
  const sigPath = get('--sig')
  const notes = get('--notes') ?? ''

  if (!outPath || !version || !platform || !url || !sigPath) {
    console.error(
      'Uso: node scripts/merge-latest-json.mjs --out <file> [--existing <file>] --version <X.Y.Z> --platform <target> --url <url> --sig <sigFile> [--notes <text>]',
    )
    process.exit(1)
  }

  let existing = null
  if (existingPath) {
    try {
      existing = JSON.parse(await readFile(existingPath, 'utf8'))
    } catch {
      existing = null
    }
  }
  const signature = await readFile(sigPath, 'utf8')
  const merged = mergeLatestJson(existing, { version, notes, platform, url, signature })
  await writeFile(outPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8')
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main()
}
