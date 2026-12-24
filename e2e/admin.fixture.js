import { expect } from '@playwright/test'
import { appReady } from './app-ready.js'
import { signUp } from '../src/sync/account.js'
import { createServer, memoryDirectory } from '../server/accounts.js'
import { memorySpaces } from '../server/spaces.js'
import { memoryStore } from '../server/memory-store.js'

const SERVER = 'https://sync.example.test'
const INVITE = 'AAAA-BBBB-CCCC-DDDD'
const DAY = 86_400_000
const base64 = (bytes) => Buffer.from(bytes).toString('base64')
/** Same text D1 returns: UTC, without a time zone. */
const at = (days, hours = 0) =>
  new Date(Date.now() + days * DAY + hours * 3_600_000).toISOString().slice(0, 19).replace('T', ' ')

const person = (id, name, email, more = {}) => ({
  id,
  name,
  email,
  createdAt: at(-40),
  lastSeenAt: at(0),
  notes: 12,
  blobBytes: 3_400_000,
  sessions: 1,
  ownedSpaces: 0,
  sharedSpaces: 0,
  ...more,
})

export const people = () => [
  person('bia', 'Bianca Moreira', 'bia@example.com', {
    notes: 214,
    blobBytes: 48_200_000,
    sessions: 3,
    ownedSpaces: 2,
    sharedSpaces: 1,
  }),
  person('caio', 'Caio Prado', 'caio@example.com', { lastSeenAt: at(-6), createdAt: at(-20) }),
  person(
    'longa',
    'Maria Antonieta de Albuquerque Figueiredo Vasconcelos',
    'maria.antonieta.de.albuquerque.figueiredo.vasconcelos@empresa-de-nome-longo.example.com',
    { lastSeenAt: at(-75), createdAt: at(-80), sessions: 0, notes: 0, blobBytes: 0 },
  ),
]

export const invites = () => [
  { hash: 'a'.repeat(64), label: 'Marina — Android', createdAt: at(-4), expiresAt: at(3) },
  { hash: 'b'.repeat(64), label: 'Tester do fórum', createdAt: at(-9), expiresAt: at(-2) },
  {
    hash: 'c'.repeat(64),
    label: 'Bianca',
    createdAt: at(-41),
    expiresAt: at(-34),
    usedAt: at(-40),
    usedBy: 'bia@example.com',
  },
]

/** Fifteen minutes of traffic; `errors` failures of the server in each of the last five. */
export function traffic({ errors = 0 } = {}) {
  const last = Math.floor(Date.now() / 60_000)
  const total = errors * 5
  return {
    minutes: Array.from({ length: 15 }, (_, i) => {
      const serverErrors = i >= 10 ? errors : 0
      const requests = 14 + ((i * 7) % 11)
      return {
        at: (last - 14 + i) * 60_000,
        requests,
        failures: serverErrors,
        serverErrors,
        ms: requests * 38,
      }
    }),
    startedAt: new Date(Date.now() - DAY).toISOString(),
    total: 286,
    activity: {
      active: 4,
      reads: 41,
      sharedWrites: 6,
      conflicts: 1,
      denied: 0,
      slow: 2,
      failures: total,
    },
    counts: { changes: 190, noteWrites: 52, blobs: 24, auth: 12, other: 8 },
    burstWrites: 9,
    burstRatio: 0.173,
    errors: { 401: 1, 409: 1, 429: 0, 507: 0, '5xx': total },
    recentErrors: Array.from({ length: Math.min(total, 6) }, (_, i) => ({
      at: new Date(Date.now() - i * 40_000).toISOString(),
      method: 'PUT',
      path: '/v1/notes/:id',
      status: 500,
      code: 'server_error',
      ms: 812,
    })),
    latency: {
      changes: { avgMs: 31, p95Ms: 74 },
      noteWrites: { avgMs: 58, p95Ms: 140 },
      blobs: { avgMs: 96, p95Ms: 310 },
      auth: { avgMs: 44, p95Ms: 90 },
    },
  }
}

export function cloudflare(today = {}) {
  const day = (i) => new Date(Date.now() - (6 - i) * DAY).toISOString().slice(0, 10)
  const totals = {
    workerRequests: 6_120,
    workerErrors: 0,
    d1RowsRead: 610_000,
    d1RowsWritten: 2_300,
  }
  return {
    daily: [3100, 4200, 3900, 5200, 6100, 5800, 6120].map((requests, i) => ({
      date: day(i),
      requests,
      errors: 0,
    })),
    d1Daily: [],
    today: { ...totals, ...today },
  }
}

/**
 * Opens the app signed in as the administrator. The routes are the real ones; only the database
 * behind them is replaced, by `state`, which the test can read and change.
 */
export async function openAdmin(page, overrides = {}) {
  const state = {
    accounts: people(),
    invites: invites(),
    telemetry: traffic(),
    cloudflare: { status: 'ok', data: cloudflare() },
    settings: { signupsPaused: false, syncDebounceMs: 10_000, syncPollMs: 300_000 },
    r2: { bytes: 2_150_000_000, writes: 4_200, reads: 38_000, month: '2026-12' },
    d1: { bytes: 21_400_000 },
    calls: [],
    overviews: 0,
    ...overrides,
  }
  const pending = (hash) => state.invites.findIndex((item) => item.hash === hash && !item.usedAt)
  const adminStore = {
    getSettings: async () => state.settings,
    updateSettings: async (patch) => (state.settings = { ...state.settings, ...patch }),
    overview: async () => {
      state.overviews++
      if (state.broken) throw new Error('broken')
      return {
        r2: state.r2,
        d1: state.d1,
        spaces: { count: 3, bytes: 9_000_000 },
        settings: state.settings,
        invites: state.invites,
        accounts: state.accounts,
      }
    },
    createInvite: async (hash, label, expiresAt) => {
      state.invites.unshift({ hash, label, createdAt: at(0), expiresAt })
    },
    replaceInvite: async (old, hash, expiresAt) => {
      const index = pending(old)
      if (index < 0) return null
      const { label } = state.invites[index]
      state.invites.splice(index, 1, { hash, label, createdAt: at(0), expiresAt })
      return { label }
    },
    revokeInvite: async (hash) => pending(hash) >= 0 && state.invites.splice(pending(hash), 1),
    revokeAccountSessions: async (id) => {
      state.calls.push(['sessions', id])
      const account = state.accounts.find((item) => item.id === id)
      const { sessions } = account
      account.sessions = 0
      return sessions
    },
    deleteAccount: async (id) => {
      state.calls.push(['delete', id])
      const index = state.accounts.findIndex((item) => item.id === id)
      return index >= 0 && Boolean(state.accounts.splice(index, 1))
    },
  }
  const directory = memoryDirectory()
  await directory.addInvite(INVITE)
  const store = memoryStore()
  const api = createServer({
    directory,
    storeFor: () => store,
    spaces: memorySpaces(directory),
    adminStore,
    adminEmails: new Set(['ana@example.com']),
    analytics: async () => state.cloudflare,
    telemetry: { record: () => () => {}, snapshot: () => state.telemetry },
  })
  const auth = { server: SERVER, email: 'ana@example.com', name: 'Ana Souza' }
  const session = await signUp({
    ...auth,
    fetch: (url, init) => api(new Request(url, init)),
    password: 'senha forte 123',
    invite: INVITE,
  })
  // The administrator is a person in the list too; other methods find only this account.
  const { id } = await directory.findAccount(auth.email)
  state.accounts.unshift(person(id, auth.name, auth.email, { sessions: 2, notes: 87 }))
  const find = directory.findAccountById
  directory.findAccountById = async (key) =>
    (await find(key)) ?? state.accounts.find((item) => item.id === key) ?? null

  await page.context().route(`${SERVER}/**`, async (route) => {
    const request = route.request()
    let response
    try {
      response = await api(
        new Request(request.url(), {
          method: request.method(),
          headers: request.headers(),
          body: ['GET', 'HEAD', 'OPTIONS'].includes(request.method())
            ? undefined
            : request.postDataBuffer(),
        }),
      )
    } catch {
      return route.abort('failed')
    }
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
  await page.addInitScript(
    (saved) => {
      window.SlothSecrets = {
        get: () => saved,
        set: (_, value) => ((saved = value), 'ok'),
        delete: () => ((saved = ''), 'ok'),
      }
    },
    JSON.stringify({
      ...auth,
      token: session.token,
      key: base64(session.key),
      publicKey: session.publicKey,
      privateKey: base64(session.privateKey),
    }),
  )
  await page.goto('/')
  await appReady(page)
  // The shortcut works only after the server says that this account is an administrator.
  await expect(async () => {
    await page.keyboard.press('Control+Alt+a')
    await expect(page.locator('.admin-page')).toBeVisible({ timeout: 500 })
  }).toPass()
  return state
}
