import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer, d1Directory, memoryDirectory } from './accounts.js'
import {
  CLOUDFLARE_FREE_LIMITS,
  createCloudflareAnalytics,
  createTelemetryTracker,
  d1Admin,
  generateInviteCode,
  parseAdminEmails,
} from './admin-routes.js'
import { miniflare } from './test-d1.js'
import { ACCOUNT_TABLES, SHARED_SPACE_TABLES, profileStore } from './profile-store.js'
import { d1Spaces } from './spaces.js'

test.after(() => miniflare.dispose())

const KEY_A = 'A'.repeat(43)
const KEY_B = 'B'.repeat(43)
const WRAPPED = 'W'.repeat(60)
const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString()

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
  await adminStore.createInvite(inv1.hash, 'Admin seed', inDays(7))
  await adminStore.createInvite(inv2.hash, 'Beta seed', inDays(7))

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
    { at: 0, requests: 0, failures: 0, serverErrors: 0, ms: 0 },
    { at: 60000, requests: 2, failures: 1, serverErrors: 1, ms: 300 },
  ])
  time += 15 * 60000
  assert.equal(tracker.snapshot().minutes.length, 15)
  assert.ok(tracker.snapshot().minutes.every((m) => m.requests === 0))
  tracker.record('GET', '/v1/changes')(200)
  assert.equal(tracker.snapshot().minutes.at(-1).requests, 1)
  assert.equal(sample.minutes[1].requests, 2)
})

/** Real server over local D1 and R2, with the administrator's session. */
async function adminServer() {
  const { db, bucket } = await miniflare()
  const adminStore = d1Admin(db, bucket)
  const telemetry = createTelemetryTracker()
  const handler = createServer({
    directory: d1Directory(db),
    storeFor: (id) => profileStore(db, bucket, id, { tables: ACCOUNT_TABLES }),
    spaces: d1Spaces(db),
    spaceStoreFor: (id) => profileStore(db, bucket, id, { tables: SHARED_SPACE_TABLES }),
    adminStore,
    adminEmails: parseAdminEmails('admin@sloth.app, other-admin@sloth.app'),
    telemetry,
  })
  const call = async (token, method, path, body) => {
    const response = await handler(
      new Request('https://sync.test' + path, {
        method,
        headers: {
          ...(token ? { authorization: 'Bearer ' + token } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
    )
    const text = await response.text()
    return { status: response.status, body: text ? JSON.parse(text) : null }
  }
  const signUp = (email, invite) =>
    call(null, 'POST', '/v1/accounts', {
      email,
      name: email.split('@')[0],
      invite,
      authKey: KEY_A,
      recoveryAuth: KEY_B,
      wrappedKey: WRAPPED,
    })
  const join = async (email) => {
    const { code, hash } = await generateInviteCode()
    await adminStore.createInvite(hash, email, inDays(7))
    const { status, body } = await signUp(email, code)
    assert.equal(status, 201)
    const me = await call(body.token, 'GET', '/v1/account/me')
    return { token: body.token, id: me.body.id }
  }
  const admin = await join('admin@sloth.app')
  const overview = async () => (await call(admin.token, 'GET', '/v1/admin/overview')).body
  return { db, bucket, handler, call, signUp, join, admin, overview, telemetry }
}

test('a new invite expires in seven days and an expired one creates no account', async () => {
  const { db, call, signUp, admin, overview } = await adminServer()
  const { status, body } = await call(admin.token, 'POST', '/v1/admin/invites', { label: 'Marina' })
  assert.equal(status, 201)
  const days = (Date.parse(body.expiresAt) - Date.now()) / 86_400_000
  assert.ok(days > 6.99 && days <= 7)
  const [listed] = (await overview()).invites.filter((item) => item.hash === body.hash)
  assert.equal(listed.expiresAt, body.expiresAt.slice(0, 19).replace('T', ' '))

  // A few minutes past the deadline, on the same day: the times must compare as times.
  await db
    .prepare("UPDATE invites SET expires_at = datetime('now', '-5 minutes') WHERE code_hash = ?")
    .bind(body.hash)
    .run()
  const late = await signUp('marina@example.com', body.code)
  assert.deepEqual([late.status, late.body.error], [403, 'invalid_invite'])

  const { body: fresh } = await call(
    admin.token,
    'POST',
    '/v1/admin/invites/' + body.hash + '/replace',
  )
  assert.equal(fresh.label, 'Marina')
  assert.notEqual(fresh.code, body.code)
  assert.equal((await signUp('marina@example.com', body.code)).status, 403)
  assert.equal((await signUp('marina@example.com', fresh.code)).status, 201)
  const { invites } = await overview()
  assert.equal(
    invites.some((item) => item.hash === body.hash),
    false,
  )
  // Used: there is nothing left to replace, and no code appears from it.
  const again = await call(admin.token, 'POST', '/v1/admin/invites/' + fresh.hash + '/replace')
  assert.equal(again.status, 404)
  assert.equal((await overview()).invites.length, invites.length)
})

test('the in-memory directory follows the same invite deadline', async () => {
  const directory = memoryDirectory()
  await directory.addInvite('AAAA-BBBB-CCCC-DDDD', { expiresAt: Date.now() - 1000 })
  const handler = createServer({ directory, storeFor: () => null })
  const response = await handler(
    new Request('https://sync.test/v1/accounts', {
      method: 'POST',
      body: JSON.stringify({
        email: 'late@example.com',
        name: 'Late',
        invite: 'AAAA-BBBB-CCCC-DDDD',
        authKey: KEY_A,
        recoveryAuth: KEY_B,
        wrappedKey: WRAPPED,
      }),
    }),
  )
  assert.equal(response.status, 403)
})

test('last access is written on use, once a day', async () => {
  const { db, call, join, overview } = await adminServer()
  const bia = await join('bia@example.com')
  const lastSeen = async () => (await overview()).accounts.find((a) => a.id === bia.id).lastSeenAt
  const set = (value) =>
    db
      .prepare('UPDATE sessions SET last_seen_at = ?1 WHERE account_id = ?2')
      .bind(value, bia.id)
      .run()
  const today = new Date().toISOString().slice(0, 10)

  await set('2026-01-02 03:04:05')
  assert.equal(await lastSeen(), '2026-01-02 03:04:05')
  await call(bia.token, 'GET', '/v1/changes')
  assert.equal((await lastSeen()).slice(0, 10), today)

  // Already written today: using the app again changes nothing.
  await set(today + ' 00:00:00')
  await call(bia.token, 'GET', '/v1/changes')
  assert.equal(await lastSeen(), today + ' 00:00:00')

  // Ending the sessions does not erase when the person was last here.
  await db.prepare('UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP').run()
  const [row] = (await d1Admin(db).overview()).accounts.filter((a) => a.id === bia.id)
  assert.deepEqual([row.sessions, row.lastSeenAt], [0, today + ' 00:00:00'])
})

test('a failed last access write does not stop the request', async () => {
  const { db } = await miniflare()
  const broken = {
    ...db,
    prepare(sql) {
      if (!sql.startsWith('UPDATE sessions')) return db.prepare(sql)
      return { bind: () => ({ run: () => Promise.reject(new Error('quota')) }) }
    },
  }
  await db
    .prepare(
      "INSERT INTO accounts (id,email,name,auth_hash,wrapped_key,recovery_hash) VALUES ('a','a@b.co','A','h','w','r')",
    )
    .run()
  await db.prepare("INSERT INTO sessions (token_hash, account_id) VALUES ('t','a')").run()
  assert.equal(await d1Directory(broken).sessionAccount('t'), 'a')
})

test('removing an account erases its data and the spaces it owns, and nothing else', async () => {
  const { db, bucket, call, signUp, join, admin, overview } = await adminServer()
  const bia = await join('bia@example.com')
  const caio = await join('caio@example.com')
  const run = (sql, ...params) =>
    db
      .prepare(sql)
      .bind(...params)
      .run()
  const NOTE = "'n1', 1, 'h', 0, 'cipher', 1"
  for (const { id } of [bia, caio]) {
    await run('INSERT INTO account_notes VALUES (?, ' + NOTE + ')', id)
    await run("INSERT INTO account_blob_sizes VALUES (?, 'sha', 10)", id)
    await bucket.put('accounts/' + id + '/sha', 'image')
    // Written, but the row did not make it: still removed.
    await bucket.put('accounts/' + id + '/orphan', 'image')
  }
  // Each one owns a space where the other is a member with a restricted note and an invite.
  for (const [space, owner, member] of [
    ['s-bia', bia.id, caio.id],
    ['s-caio', caio.id, bia.id],
  ]) {
    await run('INSERT INTO spaces (id, name, owner_id) VALUES (?, ?, ?)', space, space, owner)
    for (const [id, role] of [
      [owner, 'owner'],
      [member, 'editor'],
    ])
      await run(
        "INSERT INTO space_members (space_id, account_id, role, wrapped_space_key) VALUES (?, ?, ?, 'k')",
        space,
        id,
        role,
      )
    await run('INSERT INTO shared_space_notes VALUES (?, ' + NOTE + ')', space)
    await run("INSERT INTO space_note_readers VALUES (?, 'n1', ?)", space, member)
    await run("INSERT INTO shared_space_blob_sizes VALUES (?, 'sha', 10)", space)
    await run(
      "INSERT INTO space_invites (id, space_id, inviter_id, invitee_id, role, wrapped_space_key) VALUES (?, ?, ?, ?, 'viewer', 'k')",
      'i-' + space,
      space,
      owner,
      admin.id,
    )
    await bucket.put('shared/' + space + '/sha', 'image')
  }
  const listed = (await overview()).accounts.find((item) => item.id === bia.id)
  assert.deepEqual([listed.ownedSpaces, listed.sharedSpaces, listed.admin], [1, 1, false])
  assert.equal((await overview()).spaces.count, 2)

  const path = '/v1/admin/accounts/' + bia.id
  assert.equal((await call(caio.token, 'DELETE', path)).status, 404)
  assert.equal((await call(admin.token, 'DELETE', path)).status, 204)
  assert.equal((await call(admin.token, 'DELETE', path)).status, 404)

  assert.equal((await call(bia.token, 'GET', '/v1/account/me')).status, 401)
  assert.equal((await call(caio.token, 'GET', '/v1/account/me')).status, 200)
  const count = async (sql, ...params) =>
    (
      await db
        .prepare('SELECT COUNT(*) AS n FROM ' + sql)
        .bind(...params)
        .first()
    ).n
  for (const [table, columns] of Object.entries({
    accounts: ['id'],
    sessions: ['account_id'],
    invites: ['used_by'],
    account_notes: ['space_id'],
    account_blob_sizes: ['space_id'],
    spaces: ['owner_id'],
    space_members: ['account_id'],
    space_note_readers: ['account_id'],
    space_invites: ['inviter_id', 'invitee_id'],
  }))
    for (const column of columns)
      assert.equal(await count(table + ' WHERE ' + column + ' = ?', bia.id), 0, table)
  for (const table of ['shared_space_notes', 'shared_space_blob_sizes', 'space_invites'])
    assert.equal(await count(table), 1, table)
  assert.equal(await count("space_members WHERE space_id = 's-caio'"), 1)
  const keys = (await bucket.list()).objects.map((object) => object.key).sort()
  assert.deepEqual(keys, [
    'accounts/' + caio.id + '/orphan',
    'accounts/' + caio.id + '/sha',
    'shared/s-caio/sha',
  ])
  // The e-mail is free again, with a new invite.
  const { body } = await call(admin.token, 'POST', '/v1/admin/invites', {})
  assert.equal((await signUp('bia@example.com', body.code)).status, 201)
})

test('an account survives when its images cannot be removed, so the removal can be repeated', async () => {
  const { db, join } = await adminServer()
  const bia = await join('bia@example.com')
  const failing = { list: () => Promise.reject(new Error('r2 down')) }
  await assert.rejects(d1Admin(db, failing).deleteAccount(bia.id), /r2 down/)
  const row = await db.prepare('SELECT email FROM accounts WHERE id = ?').bind(bia.id).first()
  assert.equal(row.email, 'bia@example.com')
})

test('administrators cannot be removed from the panel', async () => {
  const { call, join, admin, overview } = await adminServer()
  const other = await join('other-admin@sloth.app')
  for (const id of [admin.id, other.id]) {
    const { status, body } = await call(admin.token, 'DELETE', '/v1/admin/accounts/' + id)
    assert.deepEqual([status, body.error], [403, 'admin_account'])
  }
  assert.ok((await overview()).accounts.every((item) => item.admin))
})

test('failures outside the note routes reach the telemetry', async () => {
  const telemetry = createTelemetryTracker()
  const directory = memoryDirectory()
  await directory.addInvite('AAAA-BBBB-CCCC-DDDD')
  directory.sessionAccount = () => Promise.reject(new Error('db'))
  directory.findAccount = () => Promise.reject(new Error('db'))
  const handler = createServer({ directory, storeFor: () => null, telemetry })
  await handler(
    new Request('https://sync.test/v1/changes', { headers: { authorization: 'Bearer ' + KEY_A } }),
  )
  await handler(
    new Request('https://sync.test/v1/sessions', {
      method: 'POST',
      body: JSON.stringify({ email: 'a@b.co', authKey: KEY_A }),
    }),
  )
  assert.equal(telemetry.snapshot().errors['5xx'], 2)

  // An exception Cloudflare reports is recorded and still thrown.
  directory.sessionAccount = async () => 'a'
  directory.listSessions = () => Promise.reject(new Error('db'))
  await assert.rejects(
    handler(
      new Request('https://sync.test/v1/sessions', {
        headers: { authorization: 'Bearer ' + KEY_A },
      }),
    ),
  )
  assert.equal(telemetry.snapshot().minutes.at(-1).serverErrors, 3)
})

test('Cloudflare analytics tells missing setup from a failed answer', async () => {
  assert.deepEqual(await createCloudflareAnalytics({})(), { status: 'not_configured', data: null })
  const env = { CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a' }
  const failed = { status: 'failed', data: null }
  const answers = [
    async () => new Response('', { status: 403 }),
    async () => Response.json({ data: null, errors: [{ message: 'no access' }] }),
    async () => Promise.reject(new Error('offline')),
  ]
  for (const answer of answers)
    assert.deepEqual(await createCloudflareAnalytics(env, answer)(), failed)
  const date = new Date().toISOString().slice(0, 10)
  let calls = 0
  const analytics = createCloudflareAnalytics(env, async () => {
    calls++
    return Response.json({
      data: {
        viewer: {
          accounts: [
            {
              workersInvocationsAdaptive: [
                { dimensions: { date }, sum: { requests: 9, errors: 2 } },
              ],
              d1AnalyticsAdaptiveGroups: [
                { dimensions: { date }, sum: { rowsRead: 7, rowsWritten: 3 } },
              ],
            },
          ],
        },
      },
    })
  })
  const { status, data } = await analytics()
  assert.equal(status, 'ok')
  assert.deepEqual(data.today, {
    workerRequests: 9,
    workerErrors: 2,
    d1RowsRead: 7,
    d1RowsWritten: 3,
  })
  await analytics()
  assert.equal(calls, 1)
  assert.equal(CLOUDFLARE_FREE_LIMITS.d1Bytes, 500e6)
})
