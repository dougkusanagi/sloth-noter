import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer, d1Directory } from './accounts.js'
import {
  createTelemetryTracker,
  d1Admin,
  generateInviteCode,
  parseAdminEmails,
} from './admin-routes.js'
import { miniflare } from './test-d1.js'
import { ACCOUNT_TABLES, profileStore } from './profile-store.js'

test.after(() => miniflare.dispose())

const KEY_A = 'A'.repeat(43)
const KEY_B = 'B'.repeat(43)
const WRAPPED = 'W'.repeat(60)

test('parseAdminEmails normalizes comma-separated addresses', () => {
  const admins = parseAdminEmails(' Admin@Example.com , other@test.dev ')
  assert.equal(admins.has('admin@example.com'), true)
  assert.equal(admins.has('other@test.dev'), true)
  assert.equal(admins.has('user@example.com'), false)
})

test('createTelemetryTracker counts routes and detects rapid note write bursts', () => {
  let clock = 100_000
  const tracker = createTelemetryTracker(() => clock)
  tracker.record('GET', '/v1/changes', 'acc-1')(200)
  const f1 = tracker.record('PUT', '/v1/notes/n1', 'acc-1')
  clock += 12
  f1(200)
  clock += 5_000
  tracker.record('PUT', '/v1/notes/n1', 'acc-1')(409, 'conflict') // burst (< 15s) + 409
  clock += 20_000
  tracker.record('PUT', '/v1/notes/n2', 'acc-1')(200) // not burst
  tracker.record('GET', '/v1/blobs/abc', 'acc-1')(507, 'quota_exceeded')
  tracker.record('GET', '/v1/admin/overview', 'acc-1')(200) // ignored

  const snap = tracker.snapshot()
  assert.equal(snap.total, 5)
  assert.equal(snap.counts.changes, 1)
  assert.equal(snap.counts.noteWrites, 3)
  assert.equal(snap.counts.blobs, 1)
  assert.equal(snap.burstWrites, 1)
  assert.equal(snap.burstRatio, 0.333)
  assert.equal(snap.errors[409], 1)
  assert.equal(snap.errors[507], 1)
  assert.equal(snap.recentErrors.length, 2)
  assert.equal(snap.recentErrors[0].path, '/v1/blobs/:sha')
  assert.equal(snap.latency.noteWrites.avgMs >= 4, true)
})

test('admin routes enforce ADMIN_EMAILS and support overview, invites and session revocation', async () => {
  const { db, bucket } = await miniflare()
  const directory = d1Directory(db)
  const adminStore = d1Admin(db)
  const telemetry = createTelemetryTracker()
  const adminEmails = parseAdminEmails('admin@sloth.app')

  const handler = createServer({
    directory,
    storeFor: (id) => profileStore(db, bucket, id, { tables: ACCOUNT_TABLES }),
    adminStore,
    adminEmails,
    telemetry,
  })

  // Seed two invites to create an admin account and a regular beta user.
  const inv1 = await generateInviteCode()
  const inv2 = await generateInviteCode()
  await adminStore.createInvite(inv1.hash, 'Admin seed')
  await adminStore.createInvite(inv2.hash, 'Beta seed')

  const signup = async (email, name, invite, authKey) => {
    const res = await handler(
      new Request('https://sync.test/v1/accounts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          name,
          invite,
          authKey,
          recoveryAuth: KEY_B,
          wrappedKey: WRAPPED,
        }),
      }),
    )
    assert.equal(res.status, 201)
    return res.json()
  }

  const adminSession = await signup('admin@sloth.app', 'Admin', inv1.code, KEY_A)
  const userSession = await signup('beta@sloth.app', 'Beta', inv2.code, KEY_B)

  // /v1/account/me reports isAdmin accurately.
  const meAdmin = await handler(
    new Request('https://sync.test/v1/account/me', {
      headers: { authorization: `Bearer ${adminSession.token}` },
    }),
  )
  assert.equal(meAdmin.status, 200)
  assert.equal((await meAdmin.json()).isAdmin, true)

  const meUser = await handler(
    new Request('https://sync.test/v1/account/me', {
      headers: { authorization: `Bearer ${userSession.token}` },
    }),
  )
  assert.equal(meUser.status, 200)
  assert.equal((await meUser.json()).isAdmin, false)

  // Non-admin receives 404 (hiding admin routes).
  const hidden = await handler(
    new Request('https://sync.test/v1/admin/overview', {
      headers: { authorization: `Bearer ${userSession.token}` },
    }),
  )
  assert.equal(hidden.status, 404)

  // Admin can update remote settings and pause signups.
  const settingsRes = await handler(
    new Request('https://sync.test/v1/admin/settings', {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${adminSession.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ signupsPaused: true, syncDebounceMs: 15_000, syncPollMs: 600_000 }),
    }),
  )
  assert.equal(settingsRes.status, 200)
  const { settings } = await settingsRes.json()
  assert.deepEqual(settings, { signupsPaused: true, syncDebounceMs: 15_000, syncPollMs: 600_000 })

  // /v1/account/me propagates remote syncConfig.
  const meWithCfg = await handler(
    new Request('https://sync.test/v1/account/me', {
      headers: { authorization: `Bearer ${adminSession.token}` },
    }),
  )
  assert.deepEqual((await meWithCfg.json()).syncConfig, { debounceMs: 15_000, pollMs: 600_000 })

  // Signups are blocked with 503 while paused.
  const pausedRes = await handler(
    new Request('https://sync.test/v1/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'blocked@sloth.app',
        name: 'Blocked',
        invite: inv1.code,
        authKey: KEY_A,
        recoveryAuth: KEY_B,
        wrappedKey: WRAPPED,
      }),
    }),
  )
  assert.equal(pausedRes.status, 503)

  // Admin can create an invite with a label.
  const createdRes = await handler(
    new Request('https://sync.test/v1/admin/invites', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminSession.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ label: 'Marina — Android' }),
    }),
  )
  assert.equal(createdRes.status, 201)
  const created = await createdRes.json()
  assert.match(created.code, /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/)
  assert.equal(created.label, 'Marina — Android')

  // Admin overview returns quotas, invites and accounts.
  const overviewRes = await handler(
    new Request('https://sync.test/v1/admin/overview', {
      headers: { authorization: `Bearer ${adminSession.token}` },
    }),
  )
  assert.equal(overviewRes.status, 200)
  const overview = await overviewRes.json()
  assert.equal(overview.accounts.length, 2)
  assert.equal(overview.invites.length, 3)
  assert.ok(overview.limits.r2Bytes > 0)

  // Admin can revoke the pending invite.
  const delRes = await handler(
    new Request(`https://sync.test/v1/admin/invites/${created.hash}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${adminSession.token}` },
    }),
  )
  assert.equal(delRes.status, 204)

  // Admin can revoke beta user's sessions.
  const betaAccount = overview.accounts.find((a) => a.email === 'beta@sloth.app')
  const revokeRes = await handler(
    new Request(`https://sync.test/v1/admin/accounts/${betaAccount.id}/revoke`, {
      method: 'POST',
      headers: { authorization: `Bearer ${adminSession.token}` },
    }),
  )
  assert.equal(revokeRes.status, 200)
  assert.equal((await revokeRes.json()).revoked, 1)

  // Revoked beta session is now rejected.
  const afterRevoke = await handler(
    new Request('https://sync.test/v1/account/me', {
      headers: { authorization: `Bearer ${userSession.token}` },
    }),
  )
  assert.equal(afterRevoke.status, 401)
})

test('telemetry counts completed operations without disclosing note or member identifiers', () => {
  let ms = 0
  const tracker = createTelemetryTracker(() => ms)
  const read = tracker.record('GET', '/v1/notes/private', 'private')
  ms = 1000
  read(200)
  tracker.record('PUT', '/v1/spaces/private/notes/private')(200)
  tracker.record('PUT', '/v1/notes/private')(409)
  tracker.record('PATCH', '/v1/spaces/private/readers/private/private')(403)
  const report = tracker.snapshot()
  assert.deepEqual(report.activity, {
    active: 1,
    reads: 1,
    sharedWrites: 1,
    conflicts: 1,
    denied: 1,
    slow: 1,
    failures: 2,
  })
  assert.ok(!JSON.stringify(report).includes('private'))
  ms += 16 * 60_000
  assert.equal(tracker.snapshot().activity.active, 0)
})

test('minute chart counts completions, skips admin traffic and expires reused slots', () => {
  let time = 59800
  const tracker = createTelemetryTracker(() => time)
  tracker.record('GET', '/v1/admin/overview')(200)
  const done = tracker.record('GET', '/v1/changes')
  time = 60100
  done(503)
  tracker.record('GET', '/v1/notes/abc')(200)
  const sample = tracker.snapshot()
  assert.deepEqual(sample.minutes, [
    { at: 0, requests: 0, failures: 0, ms: 0 },
    { at: 60000, requests: 2, failures: 1, ms: 300 },
  ])
  time += 15 * 60000
  assert.equal(tracker.snapshot().minutes.length, 15)
  assert.ok(tracker.snapshot().minutes.every((m) => m.requests === 0))
  tracker.record('GET', '/v1/changes')(200)
  assert.equal(tracker.snapshot().minutes.at(-1).requests, 1)
  assert.equal(sample.minutes[1].requests, 2)
})
