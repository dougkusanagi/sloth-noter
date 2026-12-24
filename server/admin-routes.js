// Admin HTTP routes (ADR 0057): Cloudflare Free tier monitoring, sync telemetry,
// remote server settings, beta invites, account sessions and account removal (ADR 0068).
// Access is restricted to accounts whose normalized e-mail is listed in ADMIN_EMAILS.
import { CORS, sha256Hex } from './api.js'
import { FREE_LIMITS, STORED_BYTES } from './cloudflare-store.js'
import { ACCOUNT_TABLES, SHARED_SPACE_TABLES } from './profile-store.js'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const INVITE_HASH_RE = /^\/v1\/admin\/invites\/([0-9a-f]{64})$/
const INVITE_REPLACE_RE = /^\/v1\/admin\/invites\/([0-9a-f]{64})\/replace$/
const ACCOUNT_RE = /^\/v1\/admin\/accounts\/([A-Za-z0-9-]{1,80})$/
const ACCOUNT_REVOKE_RE = /^\/v1\/admin\/accounts\/([A-Za-z0-9-]{1,80})\/revoke$/
/** Days an invite waits for a sign-up. */
export const INVITE_DAYS = 7
const CF_CACHE_MS = 3 * 60_000
const SETTINGS_CACHE_MS = 15_000
const BURST_WINDOW_MS = 15_000
const MAX_RECENT_ERRORS = 20
const MAX_LATENCY_SAMPLES = 40

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS },
  })
const fail = (status, code) => json(status, { error: code })

export const CLOUDFLARE_FREE_LIMITS = {
  r2Bytes: FREE_LIMITS.bytes,
  r2BytesHard: 10e9,
  r2Writes: FREE_LIMITS.writes,
  r2WritesHard: 1_000_000,
  r2Reads: FREE_LIMITS.reads,
  r2ReadsHard: 10_000_000,
  // One database holds up to 500 MB on the free plan; 5 GB is the total of the account.
  d1Bytes: 500e6,
  d1ReadsPerDay: 5_000_000,
  d1WritesPerDay: 100_000,
  workerRequestsPerDay: 100_000,
}

export const DEFAULT_SERVER_SETTINGS = {
  signupsPaused: false,
  syncDebounceMs: 3_000,
  syncPollMs: 300_000,
}

/** Parses ADMIN_EMAILS ("a@b.com, c@d.com") into a normalized Set. */
export function parseAdminEmails(value) {
  const set = new Set()
  for (const part of String(value ?? '').split(',')) {
    const clean = part.trim().toLowerCase()
    if (clean) set.add(clean)
  }
  return set
}

/** Single-use invite: 16 Crockford base32 characters (80 bits) and its SHA-256. */
export async function generateInviteCode(bytes = crypto.getRandomValues(new Uint8Array(10))) {
  let bits = 0
  let value = 0
  let raw = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      raw += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  const code = raw.match(/.{4}/g).join('-')
  const hash = await sha256Hex(new TextEncoder().encode(raw))
  return { code, hash }
}

function classifyRoute(method, path) {
  if (method === 'GET' && path.endsWith('/changes')) return 'changes'
  if (method === 'PUT' && /\/notes\/[^/]+$/.test(path)) return 'noteWrites'
  if (path.includes('/blobs/')) return 'blobs'
  if (
    path === '/v1/sessions' ||
    path.startsWith('/v1/sessions/') ||
    path === '/v1/accounts' ||
    path === '/v1/recover' ||
    path.startsWith('/v1/pairing')
  )
    return 'auth'
  return 'other'
}

function summarizeLatency(samples) {
  if (!samples.length) return { avgMs: 0, p95Ms: 0 }
  const sorted = [...samples].sort((a, b) => a - b)
  const sum = sorted.reduce((acc, n) => acc + n, 0)
  const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))
  return {
    avgMs: Math.round(sum / sorted.length),
    p95Ms: Math.round(sorted[p95Index]),
  }
}

/**
 * Lightweight per-isolate telemetry tracker (zero D1 writes).
 * Measures request breakdown, rapid PUT /notes bursts (< 15s), latencies and recent errors.
 */
export function createTelemetryTracker(now = () => Date.now()) {
  const startedAt = now()
  const counts = { changes: 0, noteWrites: 0, blobs: 0, auth: 0, other: 0 }
  const errors = { 401: 0, 409: 0, 429: 0, 507: 0, '5xx': 0 }
  const latencySamples = { changes: [], noteWrites: [], blobs: [], auth: [] }
  const activity = { reads: 0, sharedWrites: 0, conflicts: 0, denied: 0, slow: 0, failures: 0 }
  const recentErrors = []
  let total = 0
  let burstWrites = 0
  // Bounded per Worker instance. Only the count leaves this tracker.
  const minutes = Array(15)
  const activeAccounts = new Map()
  const lastWriteByAccount = new Map()

  return {
    record(method, path, accountId = null) {
      if (path.startsWith('/v1/admin')) return () => {}
      total++
      const bucket = classifyRoute(method, path)
      counts[bucket]++
      const start = now()
      if (accountId) {
        activeAccounts.delete(accountId)
        activeAccounts.set(accountId, start)
        if (activeAccounts.size > 500) activeAccounts.delete(activeAccounts.keys().next().value)
      }
      if (bucket === 'noteWrites' && accountId) {
        const prev = lastWriteByAccount.get(accountId)
        if (prev && start - prev < BURST_WINDOW_MS) burstWrites++
        if (lastWriteByAccount.size > 500) lastWriteByAccount.clear()
        lastWriteByAccount.set(accountId, start)
      }
      return (status, code = null) => {
        const end = now()
        const elapsed = Math.max(0, end - start)
        const minute = Math.floor(end / 60000)
        const slot = minute % minutes.length
        const at = minute * 60000
        if (minutes[slot]?.at !== at)
          minutes[slot] = { at, requests: 0, failures: 0, serverErrors: 0, ms: 0 }
        minutes[slot].requests++
        minutes[slot].ms += elapsed
        if (status >= 400) minutes[slot].failures++
        if (status >= 500) minutes[slot].serverErrors++
        if (elapsed >= 1000) activity.slow++
        if (status >= 400) activity.failures++
        if (status === 403) activity.denied++
        if (status === 409 && bucket === 'noteWrites') activity.conflicts++
        if (status >= 200 && status < 300) {
          if (method === 'GET' && /\/notes\/[^/]+$/.test(path)) activity.reads++
          if (bucket === 'noteWrites' && path.startsWith('/v1/spaces/')) activity.sharedWrites++
        }
        if (latencySamples[bucket]) {
          const list = latencySamples[bucket]
          list.push(elapsed)
          if (list.length > MAX_LATENCY_SAMPLES) list.shift()
        }
        if (status >= 400) {
          if (status === 401 || status === 409 || status === 429 || status === 507) {
            errors[status]++
          } else if (status >= 500) {
            errors['5xx']++
          }
          // Strip note/blob IDs from path to avoid leaking identifiers.
          const safePath = path
            .replace(/\/readers\/.+$/, '/readers/:note/:member')
            .replace(/\/(members|invites|sessions)\/[^/]+$/, '/$1/:id')
            .replace(/\/notes\/[^/]+$/, '/notes/:id')
            .replace(/\/blobs\/[^/]+$/, '/blobs/:sha')
            .replace(/\/spaces\/[^/]+/, '/spaces/:id')
          recentErrors.unshift({
            at: new Date(now()).toISOString(),
            method,
            path: safePath,
            status,
            code: code || null,
            ms: Math.round(elapsed),
          })
          if (recentErrors.length > MAX_RECENT_ERRORS) recentErrors.pop()
        }
      }
    },
    snapshot() {
      const end = now()
      const cutoff = end - 15 * 60_000
      const last = Math.floor(end / 60000)
      const first = Math.max(last - 14, Math.floor(startedAt / 60000))
      for (const [id, time] of activeAccounts) if (time < cutoff) activeAccounts.delete(id)
      const burstRatio = counts.noteWrites > 0 ? burstWrites / counts.noteWrites : 0
      return {
        minutes: Array.from({ length: last - first + 1 }, (_, i) => {
          const at = (first + i) * 60000
          const item = minutes[(first + i) % minutes.length]
          return item?.at === at
            ? { ...item }
            : { at, requests: 0, failures: 0, serverErrors: 0, ms: 0 }
        }),
        startedAt: new Date(startedAt).toISOString(),
        total,
        activity: { ...activity, active: activeAccounts.size },
        counts: { ...counts },
        burstWrites,
        burstRatio: Number(burstRatio.toFixed(3)),
        errors: { ...errors },
        recentErrors: [...recentErrors],
        latency: {
          changes: summarizeLatency(latencySamples.changes),
          noteWrites: summarizeLatency(latencySamples.noteWrites),
          blobs: summarizeLatency(latencySamples.blobs),
          auth: summarizeLatency(latencySamples.auth),
        },
      }
    },
  }
}

/**
 * Optional Cloudflare GraphQL Analytics fetch (Workers req/day + D1 reads/writes/day).
 * Answers `{ status, data }`: the panel must tell "never set up" from "did not answer".
 */
export function createCloudflareAnalytics(env, fetchFn = globalThis.fetch) {
  let cached = null
  let cachedAt = 0

  return async function fetchAnalytics() {
    const token = env?.CF_API_TOKEN
    const accountId = env?.CF_ACCOUNT_ID
    if (!token || !accountId) return { status: 'not_configured', data: null }
    if (cached && Date.now() - cachedAt < CF_CACHE_MS) return { status: 'ok', data: cached }

    const today = new Date()
    const since7d = new Date(today.getTime() - 6 * 86_400_000).toISOString().slice(0, 10)
    const todayIso = today.toISOString().slice(0, 10)
    const workerName = env.CF_WORKER_NAME || 'sloth-note-sync'

    const query = `query ($accountTag: string!, $since: Date!, $scriptName: string!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          workersInvocationsAdaptive(
            limit: 14
            filter: { date_geq: $since, scriptName: $scriptName }
            orderBy: [date_ASC]
          ) {
            dimensions { date }
            sum { requests errors }
          }
          d1AnalyticsAdaptiveGroups(
            limit: 14
            filter: { date_geq: $since }
            orderBy: [date_ASC]
          ) {
            dimensions { date }
            sum { rowsRead rowsWritten }
          }
        }
      }
    }`

    try {
      const res = await fetchFn('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          query,
          variables: {
            accountTag: accountId,
            since: since7d,
            scriptName: workerName,
          },
        }),
      })
      if (!res.ok) return { status: 'failed', data: null }
      const payload = await res.json()
      const acct = payload?.data?.viewer?.accounts?.[0]
      if (!acct) return { status: 'failed', data: null }
      const daily = (acct.workersInvocationsAdaptive ?? []).map((g) => ({
        date: g.dimensions.date,
        requests: Number(g.sum?.requests ?? 0),
        errors: Number(g.sum?.errors ?? 0),
      }))
      const d1Daily = (acct.d1AnalyticsAdaptiveGroups ?? []).map((g) => ({
        date: g.dimensions.date,
        rowsRead: Number(g.sum?.rowsRead ?? 0),
        rowsWritten: Number(g.sum?.rowsWritten ?? 0),
      }))
      const todayWorker = daily.find((d) => d.date === todayIso) ?? { requests: 0, errors: 0 }
      const todayD1 = d1Daily.find((d) => d.date === todayIso) ?? { rowsRead: 0, rowsWritten: 0 }
      cached = {
        daily,
        d1Daily,
        today: {
          workerRequests: todayWorker.requests,
          workerErrors: todayWorker.errors,
          d1RowsRead: todayD1.rowsRead,
          d1RowsWritten: todayD1.rowsWritten,
        },
      }
      cachedAt = Date.now()
      return { status: 'ok', data: cached }
    } catch {
      return { status: 'failed', data: null }
    }
  }
}

function clampInt(value, min, max, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(max, Math.round(num)))
}

/** Same text as CURRENT_TIMESTAMP, so SQL compares both. */
const sqlTime = (date) => date.toISOString().slice(0, 19).replace('T', ' ')

/** Deletes every object under a prefix; R2 lists up to 1000 at a time. */
async function emptyPrefix(bucket, prefix) {
  let truncated = true
  while (truncated) {
    // What was listed is gone, so the next page is again the first one.
    const page = await bucket.list({ prefix })
    if (page.objects.length) await bucket.delete(page.objects.map((object) => object.key))
    truncated = page.truncated
  }
}

/** Admin queries (metadata only — never reads decrypted note content). `bucket` is for removal. */
export function d1Admin(db, bucket = null) {
  let settingsCache = null
  let settingsCacheAt = 0

  async function getSettings() {
    if (settingsCache && Date.now() - settingsCacheAt < SETTINGS_CACHE_MS) return settingsCache
    try {
      const { results } = await db.prepare('SELECT key, value FROM server_settings').all()
      const map = new Map((results ?? []).map((row) => [row.key, row.value]))
      settingsCache = {
        signupsPaused: map.get('signups_paused') === 'true',
        syncDebounceMs: clampInt(
          map.get('sync_debounce_ms'),
          1_000,
          120_000,
          DEFAULT_SERVER_SETTINGS.syncDebounceMs,
        ),
        syncPollMs: clampInt(
          map.get('sync_poll_ms'),
          30_000,
          1_800_000,
          DEFAULT_SERVER_SETTINGS.syncPollMs,
        ),
      }
    } catch {
      settingsCache = { ...DEFAULT_SERVER_SETTINGS }
    }
    settingsCacheAt = Date.now()
    return settingsCache
  }

  return {
    getSettings,
    async updateSettings(patch) {
      const current = await getSettings()
      const next = {
        signupsPaused:
          typeof patch.signupsPaused === 'boolean' ? patch.signupsPaused : current.signupsPaused,
        syncDebounceMs:
          patch.syncDebounceMs !== undefined
            ? clampInt(patch.syncDebounceMs, 1_000, 120_000, current.syncDebounceMs)
            : current.syncDebounceMs,
        syncPollMs:
          patch.syncPollMs !== undefined
            ? clampInt(patch.syncPollMs, 30_000, 1_800_000, current.syncPollMs)
            : current.syncPollMs,
      }
      const pairs = [
        ['signups_paused', String(next.signupsPaused)],
        ['sync_debounce_ms', String(next.syncDebounceMs)],
        ['sync_poll_ms', String(next.syncPollMs)],
      ]
      await db.batch(
        pairs.map(([key, value]) =>
          db
            .prepare(
              `INSERT INTO server_settings (key, value, updated_at) VALUES (?1, ?2, CURRENT_TIMESTAMP)
               ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`,
            )
            .bind(key, value),
        ),
      )
      settingsCache = next
      settingsCacheAt = Date.now()
      return next
    },
    async overview() {
      const month = new Date().toISOString().slice(0, 7)
      const [usageRow, d1BytesRow, spacesCountRow, invitesRes, accountsRes, settings] =
        await Promise.all([
          db
            .prepare(
              `SELECT (${STORED_BYTES.replace(/\s+AS total$/, '')}) AS bytes,
                COALESCE((SELECT writes FROM usage WHERE month = ?1), 0) AS writes,
                COALESCE((SELECT reads FROM usage WHERE month = ?1), 0) AS reads`,
            )
            .bind(month)
            .first(),
          db
            .prepare(
              `SELECT
                COALESCE((SELECT SUM(LENGTH(envelope)) FROM notes), 0) +
                COALESCE((SELECT SUM(LENGTH(envelope)) FROM profile_notes), 0) +
                COALESCE((SELECT SUM(LENGTH(envelope)) FROM account_notes), 0) +
                COALESCE((SELECT SUM(LENGTH(envelope)) FROM shared_space_notes), 0) AS bytes`,
            )
            .first(),
          db
            .prepare(
              `SELECT COUNT(*) AS count,
                COALESCE((SELECT SUM(size) FROM shared_space_blob_sizes), 0) AS bytes
               FROM spaces`,
            )
            .first(),
          db
            .prepare(
              `SELECT i.code_hash AS hash, i.label, i.created_at AS createdAt, i.expires_at AS expiresAt,
                i.used_at AS usedAt, a.email AS usedBy
               FROM invites i LEFT JOIN accounts a ON a.id = i.used_by
               ORDER BY i.created_at DESC LIMIT 100`,
            )
            .all(),
          db
            .prepare(
              `SELECT a.id, a.name, a.email, a.created_at AS createdAt,
                (SELECT COUNT(*) FROM account_notes n WHERE n.space_id = a.id AND n.deleted = 0) AS notes,
                (SELECT COALESCE(SUM(b.size), 0) FROM account_blob_sizes b WHERE b.space_id = a.id) AS blobBytes,
                (SELECT COUNT(*) FROM sessions s WHERE s.account_id = a.id AND s.revoked_at IS NULL) AS sessions,
                (SELECT MAX(COALESCE(s.last_seen_at, s.created_at)) FROM sessions s WHERE s.account_id = a.id) AS lastSeenAt,
                (SELECT COUNT(*) FROM spaces p WHERE p.owner_id = a.id) AS ownedSpaces,
                (SELECT COUNT(*) FROM spaces p WHERE p.owner_id = a.id AND EXISTS (
                  SELECT 1 FROM space_members m WHERE m.space_id = p.id AND m.account_id <> a.id
                )) AS sharedSpaces
               FROM accounts a ORDER BY a.created_at DESC LIMIT 100`,
            )
            .all(),
          getSettings(),
        ])

      return {
        r2: {
          bytes: Number(usageRow?.bytes ?? 0),
          writes: Number(usageRow?.writes ?? 0),
          reads: Number(usageRow?.reads ?? 0),
          month,
        },
        d1: {
          bytes: Number(d1BytesRow?.bytes ?? 0),
        },
        spaces: {
          count: Number(spacesCountRow?.count ?? 0),
          bytes: Number(spacesCountRow?.bytes ?? 0),
        },
        settings,
        invites: invitesRes.results ?? [],
        accounts: (accountsRes.results ?? []).map((a) => ({
          id: a.id,
          name: a.name,
          email: a.email,
          createdAt: a.createdAt,
          notes: Number(a.notes ?? 0),
          blobBytes: Number(a.blobBytes ?? 0),
          sessions: Number(a.sessions ?? 0),
          lastSeenAt: a.lastSeenAt ?? null,
          ownedSpaces: Number(a.ownedSpaces ?? 0),
          sharedSpaces: Number(a.sharedSpaces ?? 0),
        })),
      }
    },
    async createInvite(hash, label, expiresAt) {
      await db
        .prepare('INSERT INTO invites (code_hash, label, expires_at) VALUES (?1, ?2, ?3)')
        .bind(hash, label ? String(label).trim().slice(0, 80) : null, sqlTime(new Date(expiresAt)))
        .run()
    },
    /** A new code in the place of an unused one, which stops working; null if it was used. */
    async replaceInvite(oldHash, hash, expiresAt) {
      const [created] = await db.batch([
        db
          .prepare(
            `INSERT INTO invites (code_hash, label, expires_at)
             SELECT ?1, label, ?2 FROM invites WHERE code_hash = ?3 AND used_by IS NULL
             RETURNING label`,
          )
          .bind(hash, sqlTime(new Date(expiresAt)), oldHash),
        db.prepare('DELETE FROM invites WHERE code_hash = ?1 AND used_by IS NULL').bind(oldHash),
      ])
      return created.results?.[0] ?? null
    },
    async revokeInvite(hash) {
      const res = await db
        .prepare('DELETE FROM invites WHERE code_hash = ?1 AND used_by IS NULL')
        .bind(hash)
        .run()
      return Boolean(res.meta.changes)
    },
    async revokeAccountSessions(accountId) {
      const res = await db
        .prepare(
          'UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE account_id = ?1 AND revoked_at IS NULL',
        )
        .bind(accountId)
        .run()
      return Number(res.meta.changes ?? 0)
    },
    /**
     * Removes an account with its notes, images and the shared spaces it owns. The rows go last:
     * if the images fail, the account is still in the list and the removal can be repeated.
     */
    async deleteAccount(accountId) {
      const account = await db
        .prepare('SELECT id FROM accounts WHERE id = ?1')
        .bind(accountId)
        .first()
      if (!account) return false
      if (!bucket) throw new Error('no bucket')
      // Nothing new arrives from the person's devices from here on.
      await this.revokeAccountSessions(accountId)
      const { results: owned } = await db
        .prepare('SELECT id FROM spaces WHERE owner_id = ?1')
        .bind(accountId)
        .all()
      await emptyPrefix(bucket, `${ACCOUNT_TABLES.prefix}/${accountId}/`)
      for (const { id } of owned ?? [])
        await emptyPrefix(bucket, `${SHARED_SPACE_TABLES.prefix}/${id}/`)
      const OWNED = 'space_id IN (SELECT id FROM spaces WHERE owner_id = ?1)'
      await db.batch(
        [
          `DELETE FROM space_note_readers WHERE account_id = ?1 OR ${OWNED}`,
          `DELETE FROM space_invites WHERE inviter_id = ?1 OR invitee_id = ?1 OR ${OWNED}`,
          `DELETE FROM space_members WHERE account_id = ?1 OR ${OWNED}`,
          `DELETE FROM shared_space_notes WHERE ${OWNED}`,
          `DELETE FROM shared_space_blob_sizes WHERE ${OWNED}`,
          'DELETE FROM spaces WHERE owner_id = ?1',
          'DELETE FROM account_notes WHERE space_id = ?1',
          'DELETE FROM account_blob_sizes WHERE space_id = ?1',
          'DELETE FROM sessions WHERE account_id = ?1',
          // Not "unused" again: the code that made the account goes away with it.
          'DELETE FROM invites WHERE used_by = ?1',
          'DELETE FROM accounts WHERE id = ?1',
        ].map((sql) => db.prepare(sql).bind(accountId)),
      )
      return true
    },
  }
}

const inviteDeadline = () => new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString()

/** Handles /v1/admin/* for authenticated admin accounts; answers 404 to non-admins. */
export async function routeAdmin({
  request,
  accountId,
  directory,
  adminStore,
  adminEmails,
  telemetry = null,
  analytics = null,
}) {
  const path = new URL(request.url).pathname
  if (!path.startsWith('/v1/admin')) return null
  if (!adminStore || !adminEmails?.size) return fail(404, 'not_found')

  const account = await directory.findAccountById(accountId)
  if (!account || !adminEmails.has(account.email.toLowerCase())) return fail(404, 'not_found')

  if (request.method === 'GET' && path === '/v1/admin/overview') {
    const [data, cf] = await Promise.all([
      adminStore.overview(),
      analytics ? analytics() : { status: 'not_configured', data: null },
    ])
    return json(200, {
      ...data,
      accounts: data.accounts.map((item) => ({
        ...item,
        admin: adminEmails.has(item.email.toLowerCase()),
      })),
      limits: CLOUDFLARE_FREE_LIMITS,
      telemetry: telemetry ? telemetry.snapshot() : null,
      cloudflare: cf.data,
      cloudflareStatus: cf.status,
      adminEmail: account.email,
      generatedAt: new Date().toISOString(),
    })
  }

  if (request.method === 'PUT' && path === '/v1/admin/settings') {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return fail(400, 'bad_request')
    const settings = await adminStore.updateSettings(body)
    return json(200, { settings })
  }

  if (request.method === 'POST' && path === '/v1/admin/invites') {
    const body = await request.json().catch(() => ({}))
    const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 80) : null
    const { code, hash } = await generateInviteCode()
    const expiresAt = inviteDeadline()
    await adminStore.createInvite(hash, label || null, expiresAt)
    return json(201, {
      code,
      hash,
      label: label || null,
      createdAt: new Date().toISOString(),
      expiresAt,
    })
  }

  const replaceMatch = INVITE_REPLACE_RE.exec(path)
  if (request.method === 'POST' && replaceMatch) {
    const { code, hash } = await generateInviteCode()
    const expiresAt = inviteDeadline()
    const replaced = await adminStore.replaceInvite(replaceMatch[1], hash, expiresAt)
    if (!replaced) return fail(404, 'not_found')
    return json(201, {
      code,
      hash,
      label: replaced.label ?? null,
      createdAt: new Date().toISOString(),
      expiresAt,
    })
  }

  const inviteMatch = INVITE_HASH_RE.exec(path)
  if (request.method === 'DELETE' && inviteMatch) {
    const removed = await adminStore.revokeInvite(inviteMatch[1])
    return removed ? new Response(null, { status: 204, headers: CORS }) : fail(404, 'not_found')
  }

  const revokeMatch = ACCOUNT_REVOKE_RE.exec(path)
  if (request.method === 'POST' && revokeMatch) {
    const revoked = await adminStore.revokeAccountSessions(revokeMatch[1])
    return json(200, { revoked })
  }

  const accountMatch = ACCOUNT_RE.exec(path)
  if (request.method === 'DELETE' && accountMatch) {
    const target = await directory.findAccountById(accountMatch[1])
    if (!target) return fail(404, 'not_found')
    // Administrators, the caller included, leave ADMIN_EMAILS first.
    if (adminEmails.has(target.email.toLowerCase())) return fail(403, 'admin_account')
    const removed = await adminStore.deleteAccount(target.id)
    return removed ? new Response(null, { status: 204, headers: CORS }) : fail(404, 'not_found')
  }

  return fail(404, 'not_found')
}
