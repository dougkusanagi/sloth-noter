import assert from 'node:assert/strict'
import test from 'node:test'
import { adminStatus, daysSince, inviteState, quotas, serverDate } from './admin-status.js'

const NOW = Date.parse('2026-12-24T15:00:00Z')
const DAY = 86_400_000
const LIMITS = {
  r2Bytes: 9e9,
  r2Writes: 900_000,
  r2Reads: 9_000_000,
  d1Bytes: 500e6,
  d1ReadsPerDay: 5_000_000,
  d1WritesPerDay: 100_000,
  workerRequestsPerDay: 100_000,
}
const minutes = (more = {}) =>
  Array.from({ length: 15 }, (_, i) => ({
    at: NOW - (14 - i) * 60_000,
    requests: 20,
    failures: 0,
    serverErrors: 0,
    ms: 400,
    ...more,
  }))
const healthy = (more = {}) => ({
  r2: { bytes: 1e9, writes: 1000, reads: 1000 },
  d1: { bytes: 1e6 },
  limits: LIMITS,
  settings: { signupsPaused: false },
  telemetry: { minutes: minutes() },
  cloudflareStatus: 'ok',
  ...more,
  cloudflare:
    more.cloudflare === null
      ? null
      : {
          today: {
            workerRequests: 5000,
            workerErrors: 0,
            d1RowsRead: 100_000,
            d1RowsWritten: 1000,
            ...more.today,
          },
        },
})
const verdict = (more) => {
  const { state, alerts } = adminStatus(healthy(more), NOW)
  return [state, alerts.map((alert) => alert.quota ?? alert.id)]
}

test('a server without errors, near no limit and fully measured is fine', () => {
  assert.deepEqual(verdict(), ['ok', []])
})

test('server errors take the green away even with free quotas', () => {
  assert.deepEqual(verdict({ telemetry: { minutes: minutes({ serverErrors: 6 }) } }), [
    'danger',
    ['errors'],
  ])
  const one = minutes()
  one[14].serverErrors = 5
  assert.deepEqual(verdict({ telemetry: { minutes: one } }), ['warn', ['errors']])
  assert.deepEqual(verdict({ today: { workerErrors: 800 } }), ['danger', ['errorsToday']])
  // One failure in 5000 requests is noise.
  assert.deepEqual(verdict({ today: { workerErrors: 1 } }), ['ok', []])
})

test('refusals and old errors are not failures of the server', () => {
  assert.deepEqual(verdict({ telemetry: { minutes: minutes({ failures: 9 }) } }), ['ok', []])
  const old = minutes({ serverErrors: 9 }).map((minute) => ({ ...minute, at: minute.at - DAY }))
  assert.deepEqual(verdict({ telemetry: { minutes: old } }), ['ok', []])
})

test('daily database reads count as a limit', () => {
  assert.deepEqual(verdict({ today: { d1RowsRead: 3_600_000 } }), ['warn', ['d1ReadsDay']])
  assert.deepEqual(verdict({ today: { d1RowsRead: 5_500_000 } }), ['danger', ['d1ReadsDay']])
})

test('missing Cloudflare data is said, with its reason, and hides no worse problem', () => {
  const none = { cloudflare: null, cloudflareStatus: 'not_configured' }
  assert.deepEqual(verdict(none), ['incomplete', ['cloudflareMissing']])
  assert.deepEqual(verdict({ ...none, cloudflareStatus: 'failed' }), [
    'incomplete',
    ['cloudflareFailed'],
  ])
  assert.equal(verdict({ ...none, d1: { bytes: 490e6 } })[0], 'danger')
})

test('paused sign-ups are a reminder, not a problem', () => {
  assert.deepEqual(verdict({ settings: { signupsPaused: true } }), ['ok', ['signupsPaused']])
})

test('quotas come from the closest to its limit', () => {
  const list = quotas(healthy({ today: { d1RowsRead: 2_000_000 } }))
  assert.equal(list.length, 7)
  assert.equal(list[0].id, 'd1ReadsDay')
  assert.equal(list[0].pct, 40)
  assert.equal(quotas(healthy({ cloudflare: null })).length, 4)
  assert.deepEqual(quotas(), [])
})

test('invites say how long they still have', () => {
  const at = (ms) => new Date(NOW + ms).toISOString().slice(0, 19).replace('T', ' ')
  const state = (ms) => inviteState({ expiresAt: at(ms) }, NOW)
  assert.deepEqual(state(7 * DAY - 2000), { state: 'pending', days: 7 })
  assert.deepEqual(state(3 * DAY), { state: 'pending', days: 3 })
  assert.deepEqual(state(DAY - 1000), { state: 'pending', days: 0 })
  assert.deepEqual(state(-1000), { state: 'expired' })
  assert.deepEqual(inviteState({ expiresAt: null }, NOW), { state: 'pending', days: null })
  assert.deepEqual(inviteState({ usedAt: at(0), expiresAt: at(-DAY) }, NOW), { state: 'used' })
})

test('server times are UTC and days follow the calendar of the device', () => {
  assert.equal(serverDate('2026-12-24 10:00:00').toISOString(), '2026-12-24T10:00:00.000Z')
  assert.equal(serverDate('2026-12-24T10:00:00.000Z').toISOString(), '2026-12-24T10:00:00.000Z')
  assert.equal(serverDate(null), null)
  assert.equal(serverDate('?'), null)
  const night = new Date(2026, 11, 23, 23, 50).getTime()
  const morning = new Date(2026, 11, 24, 0, 10).getTime()
  assert.equal(daysSince(night, morning), 1)
  assert.equal(daysSince(night, night + 60_000), 0)
  assert.equal(daysSince(morning, night), 0)
})
