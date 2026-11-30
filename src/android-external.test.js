import assert from 'node:assert/strict'
import { test } from 'node:test'
import { androidExternalInvoke } from './mobile/android-external.js'
import { EXTERNAL_READ, EXTERNAL_RELEASE, EXTERNAL_WRITE } from './external-notes.js'
import { setLanguage } from './i18n.js'

function fakeBridge() {
  const calls = []
  return {
    calls,
    SlothSystem: {
      externalRead: (uri) => (calls.push(['read', uri]), '{"ok":true,"text":"disco"}'),
      externalWrite: (uri, text, expected) => (
        calls.push(['write', uri, text, expected]),
        expected === 'disco' ? '{"ok":true}' : '{"ok":false,"error":"changed"}'
      ),
      externalRelease: (uri) => (calls.push(['release', uri]), '{"ok":true}'),
    },
  }
}

test('content:// files go to the Android bridge with the desktop rules', async () => {
  setLanguage('pt-BR')
  const target = fakeBridge()
  const tauri = []
  const invoke = androidExternalInvoke((...args) => (tauri.push(args), 'tauri'), target)
  const uri = 'content://files/1'
  assert.equal(await invoke(EXTERNAL_READ, { path: uri }), 'disco')
  assert.equal(
    await invoke(EXTERNAL_WRITE, { path: uri, contents: 'novo', expected: 'disco' }),
    undefined,
  )
  await assert.rejects(
    invoke(EXTERNAL_WRITE, { path: uri, contents: 'novo', expected: 'velho' }),
    /alterado fora do Sloth Note/,
  )
  await invoke(EXTERNAL_RELEASE, { path: uri })
  assert.deepEqual(
    target.calls.map((call) => call[0]),
    ['read', 'write', 'write', 'release'],
  )
  assert.equal(tauri.length, 0)
})

test('desktop paths and other commands still go to Tauri', async () => {
  const target = fakeBridge()
  const tauri = []
  const invoke = androidExternalInvoke((...args) => (tauri.push(args), 'tauri'), target)
  assert.equal(await invoke(EXTERNAL_READ, { path: '/home/a.md' }), 'tauri')
  assert.equal(await invoke('read_state'), 'tauri')
  assert.equal(target.calls.length, 0)
  const plain = androidExternalInvoke(() => 'tauri', {})
  assert.equal(await plain(EXTERNAL_READ, { path: 'content://x' }), 'tauri')
})
