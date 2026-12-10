const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/dougkusanagi/sloth-noter/releases/latest'
const GITHUB_RELEASES_LIST_URL =
  'https://api.github.com/repos/dougkusanagi/sloth-noter/releases?per_page=10'

/** Compares two SemVer strings (`X.Y.Z`, optional leading `v`). Returns -1, 0, or 1. */
export function compareSemver(a, b) {
  const parse = (v) =>
    String(v ?? '')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0)
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < 3; i++) {
    const da = pa[i] ?? 0
    const db = pb[i] ?? 0
    if (da > db) return 1
    if (da < db) return -1
  }
  return 0
}

/**
 * Extracts an Android arm64 APK update from either a Tauri `latest.json` manifest
 * (`platforms['android-aarch64']`) or a GitHub Releases API payload.
 * Returns null when the remote version is not newer than `currentVersion` or no APK is present.
 */
export function parseAndroidUpdatePayload(payload, currentVersion) {
  if (!payload || typeof payload !== 'object') return null

  // 1. Tauri latest.json format with optional android-aarch64 platform entry.
  if (payload.platforms && typeof payload.platforms === 'object') {
    const entry = payload.platforms['android-aarch64'] ?? payload.platforms.android
    const version = String(payload.version ?? '').replace(/^v/i, '')
    if (!entry?.url || !version) return null
    if (compareSemver(version, currentVersion) <= 0) return null
    return {
      version,
      url: String(entry.url),
      sha256: entry.sha256 ? String(entry.sha256).trim().toLowerCase() : null,
      notes: typeof payload.notes === 'string' ? payload.notes : '',
    }
  }

  // 2. GitHub Releases API format.
  const tag = String(payload.tag_name ?? payload.name ?? '').replace(/^v/i, '')
  if (!tag || !Array.isArray(payload.assets)) return null
  if (compareSemver(tag, currentVersion) <= 0) return null

  const apk =
    payload.assets.find((a) => /android-arm64\.apk$/i.test(a?.name ?? '')) ??
    payload.assets.find((a) => /\.apk$/i.test(a?.name ?? ''))
  if (!apk?.browser_download_url) return null

  const shaAsset = payload.assets.find(
    (a) => a?.name === `${apk.name}.sha256` || /android-arm64\.apk\.sha256$/i.test(a?.name ?? ''),
  )

  return {
    version: tag,
    url: String(apk.browser_download_url),
    sha256Url: shaAsset?.browser_download_url ? String(shaAsset.browser_download_url) : null,
    sha256: null,
    size: typeof apk.size === 'number' ? apk.size : null,
    notes: typeof payload.body === 'string' ? payload.body : '',
  }
}

/** Checks GitHub Releases for a newer Android arm64 APK. */
export async function checkAndroidUpdate({
  currentVersion,
  endpoint = GITHUB_LATEST_RELEASE_URL,
  fallbackEndpoint = GITHUB_RELEASES_LIST_URL,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  if (!fetchImpl || !currentVersion) return null
  const fetchOptions = {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
    signal,
  }
  const response = await fetchImpl(endpoint, fetchOptions)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const payload = await response.json()
  let parsed = parseAndroidUpdatePayload(payload, currentVersion)

  // If the latest release has no APK yet (e.g. desktop published before Android CI finished),
  // scan recent published releases for the newest available Android APK.
  if (
    !parsed &&
    fallbackEndpoint &&
    endpoint === GITHUB_LATEST_RELEASE_URL &&
    payload &&
    typeof payload === 'object' &&
    !payload.platforms
  ) {
    try {
      const listRes = await fetchImpl(fallbackEndpoint, fetchOptions)
      if (listRes.ok) {
        const releases = await listRes.json()
        if (Array.isArray(releases)) {
          for (const release of releases) {
            if (release?.draft || release?.prerelease) continue
            const candidate = parseAndroidUpdatePayload(release, currentVersion)
            if (candidate && (!parsed || compareSemver(candidate.version, parsed.version) > 0)) {
              parsed = candidate
            }
          }
        }
      }
    } catch {
      // Fallback lookup is best-effort; keep null if unavailable.
    }
  }
  if (!parsed) return null

  if (!parsed.sha256 && parsed.sha256Url) {
    try {
      const shaRes = await fetchImpl(parsed.sha256Url, { cache: 'no-store', signal })
      if (shaRes.ok) {
        const text = (await shaRes.text()).trim()
        const match = /^[a-f0-9]{64}/i.exec(text)
        if (match) parsed.sha256 = match[0].toLowerCase()
      }
    } catch {
      // Optional checksum file; proceed without blocking if unavailable.
    }
  }
  return parsed
}

/** Returns the native Android updater bridge when running inside the Android APK. */
export function getAndroidUpdaterBridge() {
  if (typeof window === 'undefined') return null
  const bridge = window.SlothUpdater
  return bridge && typeof bridge.downloadAndInstall === 'function' ? bridge : null
}
