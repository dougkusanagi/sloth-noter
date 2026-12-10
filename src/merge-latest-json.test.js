import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeLatestJson } from '../scripts/merge-latest-json.mjs'

test('mergeLatestJson creates a payload and preserves existing platforms when merging', () => {
  const first = mergeLatestJson(null, {
    version: '0.88.4',
    notes: 'Notas da versão',
    pubDate: '2026-12-10T15:00:00.000Z',
    platform: 'linux-x86_64',
    url: 'https://example.com/Sloth.AppImage',
    signature: 'sig-linux\n',
  })

  assert.equal(first.version, '0.88.4')
  assert.equal(first.platforms['linux-x86_64'].signature, 'sig-linux')

  const merged = mergeLatestJson(first, {
    version: '0.88.4',
    platform: 'windows-x86_64',
    url: 'https://example.com/Sloth-setup.exe',
    signature: 'sig-win\n',
  })

  assert.equal(merged.notes, 'Notas da versão')
  assert.equal(merged.pub_date, '2026-12-10T15:00:00.000Z')
  assert.deepEqual(Object.keys(merged.platforms).sort(), ['linux-x86_64', 'windows-x86_64'])
  assert.equal(merged.platforms['windows-x86_64'].signature, 'sig-win')
})
