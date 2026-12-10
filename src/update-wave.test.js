import test from 'node:test'
import assert from 'node:assert/strict'
import { triggerUpdateWave } from './update-wave.js'

test('triggerUpdateWave resolves immediately when window/document are unavailable', async () => {
  const result = triggerUpdateWave({ x: 100, y: 20, variant: 'install' })
  assert.ok(result instanceof Promise)
  await result
})

test('triggerUpdateWave resolves immediately under prefers-reduced-motion', async () => {
  const prevWindow = globalThis.window
  const prevDocument = globalThis.document
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 800,
    matchMedia: (query) => ({ matches: query.includes('prefers-reduced-motion') }),
  }
  globalThis.document = {
    documentElement: { dataset: {}, getAttribute: () => null },
    body: { appendChild: () => {} },
    createElement: () => ({}),
  }
  try {
    const result = triggerUpdateWave({ x: 100, y: 20, variant: 'install' })
    assert.ok(result instanceof Promise)
    await result
    assert.equal(globalThis.document.documentElement.dataset.updateWave, undefined)
  } finally {
    globalThis.window = prevWindow
    globalThis.document = prevDocument
  }
})
