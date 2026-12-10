import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  checkAndroidUpdate,
  compareSemver,
  parseAndroidUpdatePayload,
} from './mobile/android-updates.js'

test('compareSemver compares major, minor and patch ignoring leading v', () => {
  assert.equal(compareSemver('0.80.0', '0.79.0'), 1)
  assert.equal(compareSemver('v0.79.0', '0.79.0'), 0)
  assert.equal(compareSemver('0.78.9', '0.79.0'), -1)
  assert.equal(compareSemver('1.0.0', '0.99.9'), 1)
})

test('parseAndroidUpdatePayload extracts arm64 APK from GitHub Releases API', () => {
  const release = {
    tag_name: 'v0.81.0',
    body: 'Novidades da 0.81.0',
    assets: [
      {
        name: 'Sloth-Note_0.81.0_x64-setup.exe',
        browser_download_url: 'https://example.com/w.exe',
      },
      {
        name: 'sloth-note-0.81.0-android-arm64.apk',
        browser_download_url: 'https://example.com/app.apk',
        size: 22000000,
      },
      {
        name: 'sloth-note-0.81.0-android-arm64.apk.sha256',
        browser_download_url: 'https://example.com/app.apk.sha256',
      },
    ],
  }
  const update = parseAndroidUpdatePayload(release, '0.80.0')
  assert.equal(update.version, '0.81.0')
  assert.equal(update.url, 'https://example.com/app.apk')
  assert.equal(update.sha256Url, 'https://example.com/app.apk.sha256')
  assert.equal(update.size, 22000000)

  // Already up to date -> null
  assert.equal(parseAndroidUpdatePayload(release, '0.81.0'), null)
  assert.equal(parseAndroidUpdatePayload(release, '0.82.0'), null)
})

test('parseAndroidUpdatePayload supports Tauri latest.json with android-aarch64 entry', () => {
  const manifest = {
    version: '0.81.0',
    notes: 'Melhorias',
    platforms: {
      'android-aarch64': {
        url: 'https://example.com/sloth.apk',
        sha256: 'A'.repeat(64),
      },
    },
  }
  const update = parseAndroidUpdatePayload(manifest, '0.80.0')
  assert.equal(update.version, '0.81.0')
  assert.equal(update.url, 'https://example.com/sloth.apk')
  assert.equal(update.sha256, 'a'.repeat(64))
})

test('checkAndroidUpdate resolves optional sha256 asset', async () => {
  const hash = 'b'.repeat(64)
  const fetchImpl = async (url) => {
    if (url.endsWith('.sha256')) {
      return { ok: true, text: async () => `${hash}  sloth-note-0.81.0-android-arm64.apk\n` }
    }
    return {
      ok: true,
      json: async () => ({
        tag_name: 'v0.81.0',
        assets: [
          {
            name: 'sloth-note-0.81.0-android-arm64.apk',
            browser_download_url: 'https://example.com/app.apk',
          },
          {
            name: 'sloth-note-0.81.0-android-arm64.apk.sha256',
            browser_download_url: 'https://example.com/app.apk.sha256',
          },
        ],
      }),
    }
  }
  const update = await checkAndroidUpdate({ currentVersion: '0.80.0', fetchImpl })
  assert.equal(update.version, '0.81.0')
  assert.equal(update.sha256, hash)
})

test('checkAndroidUpdate falls back to recent releases when latest has no APK yet', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    if (url.endsWith('/releases/latest')) {
      return {
        ok: true,
        json: async () => ({
          tag_name: 'v0.86.0',
          assets: [
            {
              name: 'Sloth.Note_0.86.0_amd64.AppImage',
              browser_download_url: 'https://example.com/app.AppImage',
            },
          ],
        }),
      }
    }
    return {
      ok: true,
      json: async () => [
        { tag_name: 'v0.86.0', draft: false, prerelease: false, assets: [] },
        {
          tag_name: 'v0.85.9',
          draft: false,
          prerelease: true,
          assets: [
            {
              name: 'sloth-note-0.85.9-android-arm64.apk',
              browser_download_url: 'https://example.com/pre.apk',
            },
          ],
        },
        {
          tag_name: 'v0.85.5',
          draft: false,
          prerelease: false,
          assets: [
            {
              name: 'sloth-note-0.85.5-android-arm64.apk',
              browser_download_url: 'https://example.com/0.85.5.apk',
            },
          ],
        },
      ],
    }
  }
  const update = await checkAndroidUpdate({ currentVersion: '0.85.0', fetchImpl })
  assert.equal(update.version, '0.85.5')
  assert.equal(update.url, 'https://example.com/0.85.5.apk')
  assert.equal(calls.length, 2)
})
