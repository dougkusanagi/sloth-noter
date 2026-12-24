// Accounts with e-mail and password (ADR 0024). The app derives two values from the
// password before sending anything: `authKey` proves the password, and the note key
// travels wrapped by a second key the server never sees. The server keeps only
// SHA-256 of `authKey`, of the recovery proof and of each session token.
import { CORS, createApi, rateLimiter, sha256Hex } from './api.js'
import { routeAdmin } from './admin-routes.js'
import { routeSpaces, validKeyBackup } from './spaces.js'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const KEY = /^[A-Za-z0-9_-]{43}$/
const WRAPPED = /^[A-Za-z0-9_-]{40,200}$/
const MAX_BODY = 4096
const ACCOUNT_ROUTES = new Set(['/v1/accounts', '/v1/sessions', '/v1/recover', '/v1/pairing'])
const PAIRING_TTL_MS = 2 * 60 * 1000
const PAIRING_ID_RE = /^\/v1\/pairing\/([a-f0-9-]{8,64})(\/approve)?$/
// An invite works while nobody used it and its deadline has not passed (ADR 0068).
const OPEN_INVITE = 'used_by IS NULL AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)'
const SESSION_ID_RE = /^\/v1\/sessions\/([A-Za-z0-9_-]{8,64})$/

function parseDeviceMeta(body) {
  const rawName = typeof body?.deviceName === 'string' ? body.deviceName.trim().slice(0, 80) : ''
  const rawPlatform = typeof body?.platform === 'string' ? body.platform.trim().toLowerCase() : ''
  const platform =
    rawPlatform === 'mobile' || rawPlatform === 'desktop' || rawPlatform === 'web'
      ? rawPlatform
      : null
  return {
    sessionId: crypto.randomUUID(),
    deviceName: rawName || null,
    platform,
  }
}

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS },
  })
const fail = (status, code) => json(status, { error: code })

const hash = (text) => sha256Hex(new TextEncoder().encode(text))
const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Same rules the app uses before deriving keys: trimmed, lower case. */
export const normalizeEmail = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
/** Invite codes are typed by people: case, spaces, dashes and O/0, I/L/1 do not matter. */
export const normalizeInvite = (value) =>
  String(value ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')

function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index++) diff |= a.charCodeAt(index) ^ b.charCodeAt(index)
  return diff === 0
}

async function readBody(request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return null
  try {
    const text = await request.text()
    if (text.length > MAX_BODY) return null
    const body = JSON.parse(text)
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null
  } catch {
    return null
  }
}

const validEmail = (email) => email.length <= 254 && EMAIL.test(email)

/** Per-key limiter (e-mail or invite), so one person cannot lock everyone else out. */
export function keyedLimiter({ limit = 10, windowMs = 60_000, now = () => Date.now() } = {}) {
  const limiters = new Map()
  return (key) => {
    if (limiters.size > 1000) limiters.clear()
    if (!limiters.has(key)) limiters.set(key, rateLimiter({ limit, windowMs, now }))
    return limiters.get(key)()
  }
}

/**
 * Whole server: account routes, then data routes for a session, then the legacy
 * credentials (`legacy(request)` or null). `storeFor(accountId)` returns the data store.
 */
export function createServer({
  directory,
  storeFor,
  spaces = null,
  spaceStoreFor = null,
  adminStore = null,
  adminEmails = null,
  telemetry = null,
  analytics = null,
  legacy = () => null,
  limit = () => 0,
  attempts = keyedLimiter(),
}) {
  const slowDown = (key) => {
    const wait = attempts(key)
    if (!wait) return null
    const response = fail(429, 'rate_limited')
    response.headers.set('retry-after', String(wait))
    return response
  }

  async function signup(request) {
    if (adminStore?.getSettings) {
      const settings = await adminStore.getSettings()
      if (settings?.signupsPaused) return fail(503, 'signups_paused')
    }
    const body = await readBody(request)
    const email = normalizeEmail(body?.email)
    const name = String(body?.name ?? '').trim()
    const invite = normalizeInvite(body?.invite)
    if (
      !body ||
      !validEmail(email) ||
      !name ||
      name.length > 100 ||
      !/^[0-9A-Z]{8,64}$/.test(invite) ||
      !KEY.test(body.authKey ?? '') ||
      !KEY.test(body.recoveryAuth ?? '') ||
      !WRAPPED.test(body.wrappedKey ?? '')
    )
      return fail(400, 'bad_request')
    const blocked = slowDown(`invite:${invite}`)
    if (blocked) return blocked
    const token = newToken()
    const publicKey =
      typeof body.publicKey === 'string' && body.publicKey.length <= 2048 ? body.publicKey : null
    const wrappedPrivateKey =
      typeof body.wrappedPrivateKey === 'string' && body.wrappedPrivateKey.length <= 2048
        ? body.wrappedPrivateKey
        : null
    const recoveryPrivateKey = validKeyBackup(body.recoveryPrivateKey)
      ? body.recoveryPrivateKey
      : null
    const result = await directory.createAccount({
      id: crypto.randomUUID(),
      email,
      name,
      inviteHash: await hash(invite),
      authHash: await hash(body.authKey),
      recoveryHash: await hash(body.recoveryAuth),
      wrappedKey: body.wrappedKey,
      publicKey,
      wrappedPrivateKey,
      recoveryPrivateKey,
      sessionHash: await hash(token),
      ...parseDeviceMeta(body),
    })
    if (result === 'invalid_invite') return fail(403, 'invalid_invite')
    if (result === 'email_taken') return fail(409, 'email_taken')
    return json(201, { token, name })
  }

  async function login(request) {
    const body = await readBody(request)
    const email = normalizeEmail(body?.email)
    if (!body || !validEmail(email) || !KEY.test(body.authKey ?? ''))
      return fail(400, 'bad_request')
    const blocked = slowDown(`login:${email}`)
    if (blocked) return blocked
    const account = await directory.findAccount(email)
    // Same answer for an unknown e-mail and a wrong password.
    if (!account || !sameHex(await hash(body.authKey), account.authHash))
      return fail(401, 'invalid_login')
    const token = newToken()
    await directory.createSession(account.id, await hash(token), parseDeviceMeta(body))
    return json(200, {
      token,
      name: account.name,
      wrappedKey: account.wrappedKey,
      publicKey: account.publicKey ?? null,
      wrappedPrivateKey: account.wrappedPrivateKey ?? null,
      recoveryPrivateKey: account.recoveryPrivateKey ?? null,
    })
  }

  async function recover(request) {
    const body = await readBody(request)
    const email = normalizeEmail(body?.email)
    if (
      !body ||
      !validEmail(email) ||
      !KEY.test(body.recoveryAuth ?? '') ||
      !KEY.test(body.authKey ?? '') ||
      !WRAPPED.test(body.wrappedKey ?? '')
    )
      return fail(400, 'bad_request')
    const blocked = slowDown(`login:${email}`)
    if (blocked) return blocked
    const account = await directory.findAccount(email)
    if (!account || !sameHex(await hash(body.recoveryAuth), account.recoveryHash))
      return fail(401, 'invalid_recovery')
    const token = newToken()
    // The new password replaces the old one and ends every other session.
    await directory.resetPassword(account.id, {
      authHash: await hash(body.authKey),
      wrappedKey: body.wrappedKey,
      sessionHash: await hash(token),
      ...parseDeviceMeta(body),
    })
    return json(200, {
      token,
      name: account.name,
      wrappedKey: body.wrappedKey,
      publicKey: account.publicKey ?? null,
      recoveryPrivateKey: account.recoveryPrivateKey ?? null,
    })
  }

  const pairings = new Map()
  function prunePairings() {
    const now = Date.now()
    for (const [id, entry] of pairings) {
      if (entry.expiresAt <= now) pairings.delete(id)
    }
  }
  return async function handle(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    const path = new URL(request.url).pathname
    if (request.method === 'POST' && ACCOUNT_ROUTES.has(path)) {
      const wait = limit()
      if (wait) {
        const response = fail(429, 'rate_limited')
        response.headers.set('retry-after', String(wait))
        return response
      }
    }
    try {
      if (request.method === 'POST' && path === '/v1/accounts') return await signup(request)
      if (request.method === 'POST' && path === '/v1/sessions') return await login(request)
      if (request.method === 'POST' && path === '/v1/recover') return await recover(request)
      if (request.method === 'POST' && path === '/v1/pairing') {
        prunePairings()
        const id = crypto.randomUUID()
        const expiresAt = Date.now() + PAIRING_TTL_MS
        pairings.set(id, { expiresAt, encrypted: null })
        return json(201, { id, expiresAt })
      }
      const pairMatch = PAIRING_ID_RE.exec(path)
      if (request.method === 'GET' && pairMatch && !pairMatch[2]) {
        prunePairings()
        const entry = pairings.get(pairMatch[1])
        if (!entry) return fail(404, 'not_found')
        if (!entry.encrypted) return json(200, { status: 'pending', expiresAt: entry.expiresAt })
        pairings.delete(pairMatch[1])
        return json(200, { status: 'approved', encrypted: entry.encrypted })
      }
    } catch {
      telemetry?.record(request.method, path)(500, 'server_error')
      return fail(500, 'server_error')
    }

    const header = request.headers.get('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    if (KEY.test(token)) {
      const tokenHash = await hash(token)
      let account
      try {
        account = await directory.sessionAccount(tokenHash)
      } catch {
        telemetry?.record(request.method, path)(500, 'server_error')
        return fail(500, 'server_error')
      }
      if (account) {
        const finishTelemetry = telemetry?.record(request.method, path, account) ?? (() => {})
        try {
          if (request.method === 'GET' && path === '/v1/account/me') {
            const info = await directory.findAccountById(account)
            if (!info) {
              finishTelemetry(404, 'not_found')
              return fail(404, 'not_found')
            }
            const settings = adminStore?.getSettings ? await adminStore.getSettings() : null
            finishTelemetry(200)
            return json(200, {
              id: info.id,
              email: info.email,
              name: info.name,
              isAdmin: Boolean(adminEmails?.has(info.email.toLowerCase())),
              // null: no shared-space keys yet, so there is nothing to copy.
              keyBackup: info.publicKey ? Boolean(info.recoveryPrivateKey) : null,
              ...(settings
                ? {
                    syncConfig: {
                      debounceMs: settings.syncDebounceMs,
                      pollMs: settings.syncPollMs,
                    },
                  }
                : {}),
            })
          }
          if (request.method === 'DELETE' && path === '/v1/sessions/current') {
            await directory.revokeSession(tokenHash)
            finishTelemetry(204)
            return new Response(null, { status: 204, headers: CORS })
          }
          if (request.method === 'POST' && path === '/v1/sessions/paired') {
            const blocked = slowDown('pair:' + account)
            if (blocked) {
              finishTelemetry(429)
              return blocked
            }
            const body = await readBody(request)
            if (!body) {
              finishTelemetry(400)
              return fail(400, 'bad_request')
            }
            const paired = newToken()
            await directory.createSession(account, await hash(paired), parseDeviceMeta(body))
            finishTelemetry(201)
            return json(201, { token: paired })
          }
          if (request.method === 'GET' && path === '/v1/sessions') {
            const sessions = directory.listSessions
              ? await directory.listSessions(account, tokenHash)
              : []
            finishTelemetry(200)
            return json(200, { sessions })
          }
          const sessionMatch = SESSION_ID_RE.exec(path)
          if (request.method === 'DELETE' && sessionMatch && sessionMatch[1] !== 'current') {
            const revoked = directory.revokeSessionById
              ? await directory.revokeSessionById(account, sessionMatch[1])
              : false
            finishTelemetry(revoked ? 204 : 404)
            return revoked
              ? new Response(null, { status: 204, headers: CORS })
              : fail(404, 'not_found')
          }
          const adminResponse = await routeAdmin({
            request,
            accountId: account,
            directory,
            adminStore,
            adminEmails,
            telemetry,
            analytics,
          })
          if (adminResponse) return adminResponse
          const approveMatch = PAIRING_ID_RE.exec(path)
          if (request.method === 'POST' && approveMatch && approveMatch[2] === '/approve') {
            prunePairings()
            const entry = pairings.get(approveMatch[1])
            if (!entry) {
              finishTelemetry(404, 'not_found')
              return fail(404, 'not_found')
            }
            const body = await request.json().catch(() => null)
            if (!body?.encrypted || typeof body.encrypted !== 'object') {
              finishTelemetry(400, 'bad_request')
              return fail(400, 'bad_request')
            }
            entry.encrypted = body.encrypted
            finishTelemetry(200)
            return json(200, { ok: true })
          }
          const spaceResponse = await routeSpaces({
            request,
            accountId: account,
            directory,
            spaces,
            spaceStoreFor,
            token,
            limit,
            normalizeEmail,
          })
          if (spaceResponse) {
            finishTelemetry(spaceResponse.status)
            return spaceResponse
          }
          const apiResponse = await createApi({ store: storeFor(account), token, limit })(request)
          finishTelemetry(apiResponse.status)
          return apiResponse
        } catch (error) {
          // Cloudflare still logs and counts the failure; the panel must see it too.
          finishTelemetry(500, 'server_error')
          throw error
        }
      }
    }
    return (await legacy(request)) ?? fail(401, 'unauthorized')
  }
}

/** D1 directory. Each change that must happen together runs in one batch (transaction). */
export function d1Directory(db) {
  return {
    async createAccount({
      id,
      email,
      name,
      inviteHash,
      authHash,
      recoveryHash,
      wrappedKey,
      publicKey = null,
      wrappedPrivateKey = null,
      recoveryPrivateKey = null,
      sessionHash,
      sessionId = null,
      deviceName = null,
      platform = null,
    }) {
      const invite = await db
        .prepare(`SELECT 1 FROM invites WHERE code_hash = ? AND ${OPEN_INVITE}`)
        .bind(inviteHash)
        .first()
      if (!invite) return 'invalid_invite'
      if (await db.prepare('SELECT 1 FROM accounts WHERE email = ?').bind(email).first())
        return 'email_taken'
      try {
        const [created] = await db.batch([
          // Inserts only while the invite is still unused, in the same transaction.
          db
            .prepare(
              `INSERT INTO accounts (id, email, name, auth_hash, wrapped_key, recovery_hash, public_key, wrapped_private_key, recovery_private_key)
               SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
               WHERE EXISTS (SELECT 1 FROM invites WHERE code_hash = ?10 AND ${OPEN_INVITE})`,
            )
            .bind(
              id,
              email,
              name,
              authHash,
              wrappedKey,
              recoveryHash,
              publicKey,
              wrappedPrivateKey,
              recoveryPrivateKey,
              inviteHash,
            ),
          db
            .prepare(
              `UPDATE invites SET used_by = ?1, used_at = CURRENT_TIMESTAMP
               WHERE code_hash = ?2 AND ${OPEN_INVITE}
                 AND EXISTS (SELECT 1 FROM accounts WHERE id = ?1)`,
            )
            .bind(id, inviteHash),
          db
            .prepare(
              `INSERT INTO sessions (token_hash, account_id, id, device_name, platform, last_seen_at)
               SELECT ?1, ?2, ?3, ?4, ?5, CURRENT_TIMESTAMP WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ?2)`,
            )
            .bind(sessionHash, id, sessionId, deviceName, platform),
        ])
        return created.meta.changes ? 'ok' : 'invalid_invite'
      } catch (error) {
        if (/UNIQUE/i.test(String(error?.message))) return 'email_taken'
        throw error
      }
    },
    async findAccount(email) {
      const row = await db
        .prepare(
          'SELECT id, email, name, auth_hash, wrapped_key, recovery_hash, public_key, wrapped_private_key, recovery_private_key FROM accounts WHERE email = ?',
        )
        .bind(email)
        .first()
      return (
        row && {
          id: row.id,
          email: row.email,
          name: row.name,
          authHash: row.auth_hash,
          wrappedKey: row.wrapped_key,
          recoveryHash: row.recovery_hash,
          publicKey: row.public_key ?? null,
          wrappedPrivateKey: row.wrapped_private_key ?? null,
          recoveryPrivateKey: row.recovery_private_key ?? null,
        }
      )
    },
    async findAccountById(accountId) {
      const row = await db
        .prepare(
          'SELECT id, email, name, public_key, recovery_private_key FROM accounts WHERE id = ?',
        )
        .bind(accountId)
        .first()
      return (
        row && {
          id: row.id,
          email: row.email,
          name: row.name,
          publicKey: row.public_key ?? null,
          recoveryPrivateKey: row.recovery_private_key ?? null,
        }
      )
    },
    async updateAccountKeys(
      accountId,
      { publicKey, wrappedPrivateKey, recoveryPrivateKey = null },
    ) {
      // An app from before the copy replaces the pair without one: the old copy goes away
      // unless it belongs to the same pair.
      await db
        .prepare(
          `UPDATE accounts SET
             recovery_private_key = CASE WHEN public_key = ?1 THEN COALESCE(?3, recovery_private_key) ELSE ?3 END,
             public_key = ?1, wrapped_private_key = ?2
           WHERE id = ?4`,
        )
        .bind(publicKey, wrappedPrivateKey, recoveryPrivateKey, accountId)
        .run()
    },
    /** Stores the copy only while the account still has this key pair. */
    async saveKeyBackup(accountId, { publicKey, recoveryPrivateKey }) {
      const result = await db
        .prepare('UPDATE accounts SET recovery_private_key = ? WHERE id = ? AND public_key = ?')
        .bind(recoveryPrivateKey, accountId, publicKey)
        .run()
      return result.meta.changes > 0
    },
    async createSession(
      accountId,
      sessionHash,
      { sessionId = null, deviceName = null, platform = null } = {},
    ) {
      await db
        .prepare(
          'INSERT INTO sessions (token_hash, account_id, id, device_name, platform, last_seen_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)',
        )
        .bind(sessionHash, accountId, sessionId, deviceName, platform)
        .run()
    },
    async sessionAccount(sessionHash) {
      const row = await db
        .prepare(
          `SELECT account_id, (last_seen_at IS NULL OR last_seen_at < date('now')) AS stale
           FROM sessions WHERE token_hash = ? AND revoked_at IS NULL`,
        )
        .bind(sessionHash)
        .first()
      // Last access: one write per session and day (UTC). It never stops the request.
      if (row?.stale)
        await db
          .prepare('UPDATE sessions SET last_seen_at = CURRENT_TIMESTAMP WHERE token_hash = ?')
          .bind(sessionHash)
          .run()
          .catch(() => {})
      return row?.account_id ?? null
    },
    async listSessions(accountId, currentTokenHash) {
      const { results } = await db
        .prepare(
          `SELECT token_hash, id, device_name, platform, created_at, last_seen_at
           FROM sessions
           WHERE account_id = ? AND revoked_at IS NULL
           ORDER BY COALESCE(last_seen_at, created_at) DESC`,
        )
        .bind(accountId)
        .all()
      return (results ?? []).map((row) => ({
        id: row.id || row.token_hash.slice(0, 16),
        deviceName: row.device_name ?? null,
        platform: row.platform ?? null,
        createdAt: row.created_at ?? null,
        lastSeenAt: row.last_seen_at ?? row.created_at ?? null,
        current: row.token_hash === currentTokenHash,
      }))
    },
    async revokeSessionById(accountId, sessionId) {
      const result = await db
        .prepare(
          `UPDATE sessions
           SET revoked_at = CURRENT_TIMESTAMP
           WHERE account_id = ? AND revoked_at IS NULL AND (id = ? OR substr(token_hash, 1, 16) = ?)`,
        )
        .bind(accountId, sessionId, sessionId)
        .run()
      return (result?.meta?.changes ?? 0) > 0
    },
    async revokeSession(sessionHash) {
      await db
        .prepare('UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ?')
        .bind(sessionHash)
        .run()
    },
    async resetPassword(
      accountId,
      { authHash, wrappedKey, sessionHash, sessionId = null, deviceName = null, platform = null },
    ) {
      await db.batch([
        db
          .prepare('UPDATE accounts SET auth_hash = ?, wrapped_key = ? WHERE id = ?')
          .bind(authHash, wrappedKey, accountId),
        db
          .prepare(
            'UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE account_id = ? AND revoked_at IS NULL',
          )
          .bind(accountId),
        db
          .prepare(
            'INSERT INTO sessions (token_hash, account_id, id, device_name, platform, last_seen_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)',
          )
          .bind(sessionHash, accountId, sessionId, deviceName, platform),
      ])
    },
  }
}

/** In-memory directory with the same behavior, for tests and the E2E suite. */
export function memoryDirectory() {
  const accounts = new Map()
  const invites = new Map()
  const sessions = new Map()
  return {
    async addInvite(code, { expiresAt = Infinity } = {}) {
      invites.set(await hash(normalizeInvite(code)), { usedBy: null, expiresAt })
    },
    async createAccount({
      id,
      email,
      name,
      inviteHash,
      authHash,
      recoveryHash,
      wrappedKey,
      publicKey = null,
      wrappedPrivateKey = null,
      recoveryPrivateKey = null,
      sessionHash,
      sessionId = null,
      deviceName = null,
      platform = null,
    }) {
      const invite = invites.get(inviteHash)
      if (!invite || invite.usedBy || invite.expiresAt <= Date.now()) return 'invalid_invite'
      if ([...accounts.values()].some((account) => account.email === email)) return 'email_taken'
      accounts.set(id, {
        id,
        email,
        name,
        authHash,
        recoveryHash,
        wrappedKey,
        publicKey,
        wrappedPrivateKey,
        recoveryPrivateKey,
      })
      invite.usedBy = id
      const now = new Date().toISOString()
      sessions.set(sessionHash, {
        accountId: id,
        id: sessionId || sessionHash.slice(0, 16),
        deviceName,
        platform,
        createdAt: now,
        lastSeenAt: now,
      })
      return 'ok'
    },
    async findAccount(email) {
      const account = [...accounts.values()].find((item) => item.email === email)
      return account ? { ...account } : null
    },
    async findAccountById(accountId) {
      const account = accounts.get(accountId)
      return account ? { ...account } : null
    },
    async updateAccountKeys(
      accountId,
      { publicKey, wrappedPrivateKey, recoveryPrivateKey = null },
    ) {
      const account = accounts.get(accountId)
      if (!account) return
      const kept = account.publicKey === publicKey ? account.recoveryPrivateKey : null
      Object.assign(account, {
        publicKey,
        wrappedPrivateKey,
        recoveryPrivateKey: recoveryPrivateKey ?? kept,
      })
    },
    async saveKeyBackup(accountId, { publicKey, recoveryPrivateKey }) {
      const account = accounts.get(accountId)
      if (!account || account.publicKey !== publicKey) return false
      account.recoveryPrivateKey = recoveryPrivateKey
      return true
    },
    async createSession(
      accountId,
      sessionHash,
      { sessionId = null, deviceName = null, platform = null } = {},
    ) {
      const now = new Date().toISOString()
      sessions.set(sessionHash, {
        accountId,
        id: sessionId || sessionHash.slice(0, 16),
        deviceName,
        platform,
        createdAt: now,
        lastSeenAt: now,
      })
    },
    async sessionAccount(sessionHash) {
      const session = sessions.get(sessionHash)
      const now = new Date().toISOString()
      if (session && session.lastSeenAt.slice(0, 10) < now.slice(0, 10)) session.lastSeenAt = now
      return session?.accountId ?? null
    },
    async listSessions(accountId, currentTokenHash) {
      const items = []
      for (const [tokenHash, entry] of sessions) {
        if (entry.accountId !== accountId) continue
        items.push({
          id: entry.id,
          deviceName: entry.deviceName ?? null,
          platform: entry.platform ?? null,
          createdAt: entry.createdAt ?? null,
          lastSeenAt: entry.lastSeenAt ?? entry.createdAt ?? null,
          current: tokenHash === currentTokenHash,
        })
      }
      return items
    },
    async revokeSessionById(accountId, sessionId) {
      for (const [tokenHash, entry] of sessions) {
        if (
          entry.accountId === accountId &&
          (entry.id === sessionId || tokenHash.slice(0, 16) === sessionId)
        ) {
          sessions.delete(tokenHash)
          return true
        }
      }
      return false
    },
    async revokeSession(sessionHash) {
      sessions.delete(sessionHash)
    },
    async resetPassword(
      accountId,
      { authHash, wrappedKey, sessionHash, sessionId = null, deviceName = null, platform = null },
    ) {
      Object.assign(accounts.get(accountId), { authHash, wrappedKey })
      for (const [key, value] of sessions) if (value.accountId === accountId) sessions.delete(key)
      const now = new Date().toISOString()
      sessions.set(sessionHash, {
        accountId,
        id: sessionId || sessionHash.slice(0, 16),
        deviceName,
        platform,
        createdAt: now,
        lastSeenAt: now,
      })
    },
  }
}
