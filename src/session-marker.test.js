import test from 'node:test'
import assert from 'node:assert/strict'
import { STABLE_AFTER, clearSession, earlyInterruptions, markRunning } from './session-marker.js'

function memory() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
}

test('counts only consecutive interruptions soon after opening', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const storage = memory()
  assert.equal(earlyInterruptions(storage), 0)
  markRunning(0, storage)()
  assert.equal(earlyInterruptions(storage), 1)
  markRunning(1, storage)()
  assert.equal(earlyInterruptions(storage), 2)

  markRunning(2, storage)
  context.mock.timers.tick(STABLE_AFTER)
  assert.equal(earlyInterruptions(storage), 0)
})

test('a normal close starts the count again', () => {
  const storage = memory()
  const stop = markRunning(1, storage)
  stop()
  clearSession(storage)
  assert.equal(earlyInterruptions(storage), 0)
})

test('a session that ended does not become stable later', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const storage = memory()
  markRunning(0, storage)()
  clearSession(storage)
  context.mock.timers.tick(STABLE_AFTER)
  assert.equal(storage.getItem('sloth:session-running'), null)
})

test('blocked storage does not prevent opening', () => {
  const fail = () => {
    throw new Error('blocked')
  }
  const storage = { getItem: fail, setItem: fail, removeItem: fail }
  assert.equal(earlyInterruptions(storage), 0)
  markRunning(0, storage)()
  clearSession(storage)
})
