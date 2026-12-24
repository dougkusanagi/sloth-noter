// Account calls (ADR 0024): create an account, sign in, reset the password with the
// recovery key, and sign out. The password never leaves this module: only `authKey`
// and the wrapped note key go to the server.

import { SyncError, serverRoot } from './client.js'
import {
  accountKeys,
  generateAccountKeyPair,
  generateKeyBytes,
  keyFromRecovery,
  openKeyBackup,
  recoveryKey,
  recoveryProof,
  sealKeyBackup,
  unwrapNoteKey,
  unwrapPrivateKey,
  wrapNoteKey,
  wrapPrivateKey,
} from './crypto.js'

/** The project's server. A build can point elsewhere with VITE_SYNC_SERVER. */
export const DEFAULT_SERVER =
  import.meta.env?.VITE_SYNC_SERVER || 'https://sloth-note-sync.dl-aguiar.workers.dev'
export const MIN_PASSWORD = 8

const TIMEOUT = 30_000
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SERVER_CODES = new Set([
  'invalid_invite',
  'email_taken',
  'invalid_login',
  'invalid_recovery',
  'rate_limited',
])

export const normalizeEmail = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()

/** Detects a friendly device label and platform for session listing. */
export function currentDeviceInfo() {
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent ?? '') : ''
  const isMobile =
    (typeof document !== 'undefined' && document.documentElement?.dataset?.platform === 'mobile') ||
    /Android|iPhone|iPad|iPod/i.test(ua)
  let os = 'Dispositivo'
  if (/Android/i.test(ua)) os = 'Android'
  else if (/iPhone/i.test(ua)) os = 'iPhone'
  else if (/iPad/i.test(ua)) os = 'iPad'
  else if (/Windows/i.test(ua)) os = 'Windows'
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS'
  else if (/Linux/i.test(ua)) os = 'Linux'
  const isTauri = typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__)
  return {
    deviceName: isTauri ? `Sloth Note (${os})` : `${os} (Web)`,
    platform: isMobile ? 'mobile' : isTauri ? 'desktop' : 'web',
  }
}

function checkEmail(email) {
  if (email.length > 254 || !EMAIL.test(email)) throw new SyncError('bad_email')
}

function checkPassword(password) {
  if (String(password ?? '').length < MIN_PASSWORD) throw new SyncError('weak_password')
}

async function post(server, path, body, { fetch = globalThis.fetch, token, method } = {}) {
  const root = serverRoot(server)
  let response
  try {
    response = await fetch(`${root}${path}`, {
      method: method ?? (body ? 'POST' : 'DELETE'),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new SyncError('offline')
  }
  if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400))
    throw new SyncError('redirect')
  if (response.ok) return response.status === 204 ? null : response.json()
  const code = await response
    .json()
    .then((value) => value?.error)
    .catch(() => null)
  if (SERVER_CODES.has(code))
    throw new SyncError(code, Number(response.headers.get('retry-after')) || undefined)
  if (token && response.status === 401) throw new SyncError('unauthorized')
  // A server from before accounts answers 404 (or 401 for routes it does not know).
  if (response.status === 404 || (response.status === 401 && code === 'unauthorized'))
    throw new SyncError('no_accounts')
  throw new SyncError(response.status >= 500 ? 'server_error' : 'failed')
}

/**
 * New account with a new note key. Returns the session and the recovery key to show
 * once: it is optional, and it is the only way to reset a forgotten password.
 */
export async function signUp({ server, name, email, password, invite, fetch, iterations }) {
  email = normalizeEmail(email)
  name = String(name ?? '').trim()
  if (!name) throw new SyncError('bad_name')
  checkEmail(email)
  checkPassword(password)
  if (!String(invite ?? '').trim()) throw new SyncError('invalid_invite')
  const key = generateKeyBytes()
  const { authKey, wrapKey } = await accountKeys(email, password, iterations)
  const { publicKeyJwk, privateKeyPkcs8 } = await generateAccountKeyPair()
  const result = await post(
    server,
    '/v1/accounts',
    {
      name,
      email,
      invite,
      authKey,
      wrappedKey: await wrapNoteKey(wrapKey, key, email),
      recoveryAuth: await recoveryProof(key),
      publicKey: publicKeyJwk,
      wrappedPrivateKey: await wrapPrivateKey(wrapKey, privateKeyPkcs8, email),
      recoveryPrivateKey: await sealKeyBackup(key, privateKeyPkcs8, email),
      ...currentDeviceInfo(),
    },
    { fetch },
  )
  return {
    token: result.token,
    name: result.name,
    email,
    key,
    publicKey: publicKeyJwk,
    privateKey: privateKeyPkcs8,
    recovery: await recoveryKey(key),
  }
}

/**
 * The private key kept in the recovery copy, now wrapped by the new password; null when there is
 * no copy (older server or session).
 */
async function restorePrivateKey({ server, email, key, wrapKey, result, fetch }) {
  if (!result.publicKey || !result.recoveryPrivateKey) return null
  let privateKey
  try {
    privateKey = await openKeyBackup(key, result.recoveryPrivateKey, email)
  } catch {
    return null
  }
  try {
    await post(
      server,
      '/v1/accounts/me/keys',
      {
        publicKey: result.publicKey,
        wrappedPrivateKey: await wrapPrivateKey(wrapKey, privateKey, email),
        recoveryPrivateKey: result.recoveryPrivateKey,
      },
      { fetch, token: result.token, method: 'PUT' },
    )
  } catch {
    // The copy is still there: the next sign-in restores it again.
  }
  return privateKey
}

export async function signIn({ server, email, password, fetch, iterations }) {
  email = normalizeEmail(email)
  checkEmail(email)
  if (!password) throw new SyncError('invalid_login')
  const { authKey, wrapKey } = await accountKeys(email, password, iterations)
  const result = await post(
    server,
    '/v1/sessions',
    { email, authKey, ...currentDeviceInfo() },
    { fetch },
  )
  let key
  try {
    key = await unwrapNoteKey(wrapKey, result.wrappedKey, email)
  } catch {
    throw new SyncError('invalid_login')
  }
  let publicKey = result.publicKey ?? null
  let privateKey = null
  if (publicKey && result.wrappedPrivateKey) {
    try {
      privateKey = await unwrapPrivateKey(wrapKey, result.wrappedPrivateKey, email)
    } catch {
      // Wrapped by the password from before a reset.
    }
  }
  privateKey ??= await restorePrivateKey({ server, email, key, wrapKey, result, fetch })
  // Transparent migration for accounts created before shared spaces (ADR 0054).
  if (!publicKey || !privateKey) {
    try {
      const pair = await generateAccountKeyPair()
      await post(
        server,
        '/v1/accounts/me/keys',
        {
          publicKey: pair.publicKeyJwk,
          wrappedPrivateKey: await wrapPrivateKey(wrapKey, pair.privateKeyPkcs8, email),
          recoveryPrivateKey: await sealKeyBackup(key, pair.privateKeyPkcs8, email),
        },
        { fetch, token: result.token, method: 'PUT' },
      )
      publicKey = pair.publicKeyJwk
      privateKey = pair.privateKeyPkcs8
    } catch {
      publicKey = null
      // Older server without shared spaces support: sign-in still succeeds.
    }
  }
  return { token: result.token, name: result.name, email, key, publicKey, privateKey }
}

/** Sets a new password with the recovery key; every other session of the account ends. */
export async function recoverAccount({ server, email, recovery, password, fetch, iterations }) {
  email = normalizeEmail(email)
  checkEmail(email)
  const key = await keyFromRecovery(recovery)
  if (!key) throw new SyncError('bad_recovery')
  checkPassword(password)
  const { authKey, wrapKey } = await accountKeys(email, password, iterations)
  const result = await post(
    server,
    '/v1/recover',
    {
      email,
      recoveryAuth: await recoveryProof(key),
      authKey,
      wrappedKey: await wrapNoteKey(wrapKey, key, email),
      ...currentDeviceInfo(),
    },
    { fetch },
  )
  const privateKey = await restorePrivateKey({ server, email, key, wrapKey, result, fetch })
  return {
    token: result.token,
    name: result.name,
    email,
    key,
    ...(privateKey ? { publicKey: result.publicKey, privateKey } : {}),
  }
}

/** Stores the recovery copy of the private key, for sessions created before it existed. */
export async function saveKeyBackup({ server, token, email, key, publicKey, privateKey, fetch }) {
  await post(
    server,
    '/v1/accounts/me/keys/backup',
    { publicKey, recoveryPrivateKey: await sealKeyBackup(key, privateKey, email) },
    { fetch, token, method: 'PUT' },
  )
}

/** Ends the session on the server. Failing is fine: the device forgets it anyway. */
export async function signOut({ server, token, fetch }) {
  try {
    await post(server, '/v1/sessions/current', null, { fetch, token })
  } catch {
    // Offline or already revoked.
  }
}

export async function pairSession({ server, token, fetch }) {
  const result = await post(server, '/v1/sessions/paired', currentDeviceInfo(), { token, fetch })
  if (typeof result?.token !== 'string' || result.token.length < 32) throw new SyncError('failed')
  return result.token
}

/** Lists active sessions (devices) for the authenticated account. */
export async function fetchSessions({ server, token, fetch }) {
  const result = await post(server, '/v1/sessions', null, { fetch, token, method: 'GET' })
  if (!Array.isArray(result?.sessions)) throw new SyncError('failed')
  return result.sessions
}

/** Revokes a specific session (signs out that device). */
export async function revokeSession({ server, token, sessionId, fetch }) {
  await post(server, `/v1/sessions/${encodeURIComponent(sessionId)}`, null, {
    fetch,
    token,
    method: 'DELETE',
  })
}

/** Returns `{ id, email, name, isAdmin }` for the active session, or null on older servers. */
export async function fetchAccountProfile({ server, token, fetch }) {
  if (!server || !token) return null
  try {
    return await post(server, '/v1/account/me', null, { fetch, token, method: 'GET' })
  } catch {
    return null
  }
}

/** Admin overview: Cloudflare Free tier usage, sync telemetry, invites and accounts. */
export async function fetchAdminOverview({ server, token, fetch }) {
  return post(server, '/v1/admin/overview', null, { fetch, token, method: 'GET' })
}

/** Generates a single-use beta tester invite code with an optional label. */
export async function createAdminInvite({ server, token, label = '', fetch }) {
  return post(server, '/v1/admin/invites', label ? { label } : {}, { fetch, token, method: 'POST' })
}

/** Revokes an unused invite by its SHA-256 hash. */
export async function revokeAdminInvite({ server, token, hash, fetch }) {
  return post(server, `/v1/admin/invites/${encodeURIComponent(hash)}`, null, {
    fetch,
    token,
    method: 'DELETE',
  })
}

/** Puts a new code in the place of an unused one, keeping its label. The old one stops working. */
export async function replaceAdminInvite({ server, token, hash, fetch }) {
  return post(
    server,
    `/v1/admin/invites/${encodeURIComponent(hash)}/replace`,
    {},
    { fetch, token, method: 'POST' },
  )
}

/** Removes an account with its notes, images and the shared spaces it owns. */
export async function deleteAccount({ server, token, accountId, fetch }) {
  return post(server, `/v1/admin/accounts/${encodeURIComponent(accountId)}`, null, {
    fetch,
    token,
    method: 'DELETE',
  })
}

/** Revokes all active sessions for an account ID. */
export async function revokeAccountSessions({ server, token, accountId, fetch }) {
  return post(
    server,
    `/v1/admin/accounts/${encodeURIComponent(accountId)}/revoke`,
    {},
    {
      fetch,
      token,
      method: 'POST',
    },
  )
}

/** Updates remote server settings (signupsPaused, syncDebounceMs, syncPollMs). */
export async function updateAdminSettings({ server, token, settings, fetch }) {
  return post(server, '/v1/admin/settings', settings, {
    fetch,
    token,
    method: 'PUT',
  })
}
