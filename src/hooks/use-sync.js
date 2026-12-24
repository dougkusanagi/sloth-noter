import { useCallback, useEffect, useRef, useState } from 'react'
import { SyncError, createClient } from '../sync/client.js'
import { createSpacesClient, createSpaceSyncClient } from '../sync/spaces.js'
import {
  bySharedName,
  listSharedNotes,
  publishSharedNote,
  saveSharedNote,
  readSharedNote,
} from '../sync/shared-notes.js'
import { indexedStorage, sharedCache } from '../sync/shared-cache.js'
import { runSync, previewFirstSync } from '../sync/engine.js'
import {
  createAdminInvite,
  deleteAccount,
  fetchAccountProfile,
  fetchAdminOverview,
  fetchSessions,
  pairSession,
  recoverAccount,
  revokeAccountSessions,
  replaceAdminInvite,
  revokeAdminInvite,
  revokeSession,
  saveKeyBackup,
  signIn,
  signOut,
  signUp,
  updateAdminSettings,
} from '../sync/account.js'
import { createSharedDrafts, sharedDraftKey } from '../sync/shared-drafts.js'
import { applySync, localNotes, syncState } from '../sync/document.js'
import { platformVault, probeVault, readSyncSecrets, writeSyncSecrets } from '../sync/vault.js'
import { t } from '../i18n.js'
import { clearSharedImages } from '../images.js'
import { accessLost, sharedError } from '../sync/shared-errors.js'

const INTERVAL = 5 * 60 * 1000
const AFTER_EDIT = 3 * 1000
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
// The sync state belongs to one server space: an account, or the old shared key.
const remoteOf = (saved) => (saved.email ? `${saved.server}#${saved.email}` : saved.server)
const statusOf = (saved) => ({
  server: saved.server,
  hasSpaceKeys: Boolean(saved.privateKey),
  account: saved.email ? { name: saved.name, email: saved.email } : null,
})

/** Reads and writes images under assets/ through the desktop or Android bridge. */
function imageAdapter(invoke, onWrite) {
  if (!invoke) return null
  return {
    async read(src) {
      try {
        return new Uint8Array(await invoke('image_read', { name: src }))
      } catch {
        return null
      }
    },
    async write(src, bytes) {
      await invoke('image_write', { name: src, bytes: Array.from(bytes) })
      onWrite?.()
    },
  }
}

function deviceStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

const cacheStorage = globalThis.indexedDB ? indexedStorage() : null

/** What the open note shows, from a read of the note and the space it belongs to. */
const openedNote = (note, space, id) => ({
  ...note,
  spaceName: space.name,
  role: space.role,
  readers: space.readers?.filter((r) => r.noteId === id).map((r) => r.accountId),
  members: space.role === 'owner' ? space.members.filter((m) => m.role !== 'owner') : [],
})
/** Notes of a space as the library lists them. */
const listedNotes = (notes, { role, readers }) =>
  notes.map((note) => ({
    ...note,
    owner: role === 'owner',
    readOnly:
      role === 'viewer' ||
      (role === 'editor' && Boolean(readers?.some((r) => r.noteId === note.id))),
  }))

/**
 * Sync controller. status: unavailable | off | syncing | idle | error.
 * Secrets stay in the platform vault; the sync state is saved with the document.
 */
export function useSync({ current, commit, invoke, blocked, onImagesChanged }) {
  const cacheOf = (saved) =>
    sharedCache(cacheStorage, remoteOf(saved), () => secrets.current === saved)
  /** `ask` starts a request that does not need the keys, together with the one for the space. */
  async function withSharedNotes(spaceId, action, ask) {
    const saved = secrets.current
    if (!saved?.server || !saved.token || !saved.email) throw new SyncError('unauthorized')
    const auth = { server: saved.server, token: saved.token }
    if (!saved.privateKey) throw new SyncError('noKeys')
    const spaces = createSpacesClient(auth)
    const cache = cacheOf(saved)
    const client = cache.online(createSpaceSyncClient({ ...auth, spaceId }), spaceId)
    const remote = ask?.(client)
    // The refusal of the space, below, is the one reported.
    remote?.catch(() => {})
    const space = await spaces.getSpace(spaceId).catch((cause) => {
      if (accessLost(cause)) void cache.forgetSpace(spaceId)
      throw cause
    })
    void cache.saveSpace(spaceId, space)
    const keys = await spaces.keyContext(
      spaceId,
      space.wrappedSpaceKey,
      fromBase64(saved.privateKey),
      client,
    )
    if (secrets.current !== saved) throw new SyncError('unauthorized')
    const result = await action({ client, ...keys, space, remote, cache })
    if (secrets.current !== saved) throw new SyncError('unauthorized')
    return result
  }
  /** The same action on the copy kept in this device; null when it is not enough. */
  async function fromCopy(spaceId, action) {
    const saved = secrets.current
    if (!saved?.email || !saved.privateKey) return null
    try {
      const cache = cacheOf(saved)
      const space = await cache.space(spaceId)
      if (!space) return null
      const client = cache.offline(spaceId)
      const keys = await createSpacesClient(saved).keyContext(
        spaceId,
        space.wrappedSpaceKey,
        fromBase64(saved.privateKey),
        client,
      )
      const result = await action({ client, ...keys, space })
      return secrets.current === saved ? result : null
    } catch {
      return null
    }
  }
  const forgetCopies = () => void cacheStorage?.clear().catch(() => {})

  const vault = useRef(platformVault(globalThis))
  const secrets = useRef(null)
  const [drafts] = useState(() => createSharedDrafts(deviceStorage()))
  // Open notes of the shared spaces, by note: text read and save state.
  const shared = useRef({ notes: new Map(), states: new Map() })
  // Notes shown under each space in the library: { [spaceId]: { items, error } }.
  const [sharedLists, setSharedLists] = useState({})
  function changeSharedList(spaceId, change) {
    setSharedLists((lists) => ({ ...lists, [spaceId]: change(lists[spaceId] ?? {}) }))
  }
  function changeSharedItem(spaceId, note) {
    changeSharedList(spaceId, (list) => {
      if (!list.items) return list
      const others = list.items.filter(({ id }) => id !== note.id)
      const previous = list.items.find(({ id }) => id === note.id)
      const items = note.trashed ? others : [...others, { ...previous, ...note }]
      return { ...list, items: items.sort(bySharedName) }
    })
  }
  const running = useRef(false)
  const again = useRef(false)
  const retryUntil = useRef(0)
  const [status, setStatus] = useState({ state: 'checking' })
  useEffect(() => {
    for (const entries of Object.values(shared.current)) entries.clear()
    clearSharedImages()
    setSharedLists({})
  }, [status.account?.email, status.server])
  // Latest values without re-creating `run` on every render.
  const live = useRef({})
  live.current = { ...live.current, commit, invoke, blocked, onImagesChanged }

  /** Saves over the revision read and returns the new one; `trashed` takes it out of the space. */
  async function saveShared(spaceId, id, { revision, body, trashed }) {
    const adapter = imageAdapter(live.current.invoke)
    const result = await withSharedNotes(
      spaceId,
      (context) =>
        saveSharedNote({
          ...context,
          id,
          revision,
          body,
          trashed,
          readImage: (name) => adapter?.read(name),
        }),
      (client) => client.getNote(id),
    )
    changeSharedItem(spaceId, { id, name: result.name, body, trashed })
    return result
  }

  /** Sends what was left from shared notes that are closed now. */
  async function sendSharedDrafts() {
    const saved = secrets.current
    if (!saved?.privateKey) return
    for (const { key, spaceId, id } of drafts.waiting()) {
      if (secrets.current !== saved) return
      if (key !== sharedDraftKey(saved.server, saved.email, spaceId, id)) continue
      try {
        await drafts.send(
          key,
          async ({ source, revision }) =>
            (await saveShared(spaceId, id, { revision, body: source })).revision,
        )
      } catch (error) {
        // The draft stays for the next sync; a conflict waits for the person.
        if (error?.code === 'offline') return
      }
    }
  }
  const sendDraftsRef = useRef(null)
  sendDraftsRef.current = sendSharedDrafts

  const runRef = useRef(null)
  const run = useCallback(
    async (options) => {
      const auto = options?.auto === true
      const saved = secrets.current
      if (!saved || live.current.blocked) return
      if (running.current) {
        // The snapshot in flight may miss the latest edit: run once more when it ends.
        again.current = true
        return
      }
      if (auto && Date.now() < retryUntil.current) return
      running.current = true
      setStatus((previous) => ({ ...previous, state: 'syncing' }))
      let wroteImage = false
      try {
        const client = createClient({ server: saved.server, token: saved.token })
        const remote = remoteOf(saved)
        const document = current.current
        const snapshot = localNotes(document)
        const before = syncState(document, remote)
        const result = await runSync({
          client,
          key: fromBase64(saved.key),
          local: snapshot,
          state: before,
          deferConflicts: true,
          images: imageAdapter(live.current.invoke, () => {
            wroteImage = true
          }),
          labels: {
            conflict: t('sync.conflictMark'),
            end: t('sync.conflictEnd'),
            ours: t('sync.thisDevice'),
            theirs: t('sync.otherDevice'),
          },
        })
        if (wroteImage) live.current.onImagesChanged?.()
        // Apply on the latest document: edits typed meanwhile are kept (applySync).
        // A run that changed nothing does not save, so it never triggers another run.
        const changed =
          result.apply.upsert.length ||
          result.apply.remove.length ||
          current.current.sync?.server !== remote ||
          JSON.stringify(result.state) !== JSON.stringify(before)
        if (changed)
          live.current.commit(
            applySync(current.current, { server: remote, snapshot, before, result }),
            'sistema',
          )
        if (result.error === 'rate_limited' && result.retryAfter)
          retryUntil.current = Date.now() + result.retryAfter * 1000
        else if (!result.error) retryUntil.current = 0
        setStatus({
          state: result.error ? 'error' : 'idle',
          error: result.error,
          at: Date.now(),
          conflicts: result.conflicts.length,
          ...statusOf(saved),
        })
        void sendDraftsRef.current()
      } catch (error) {
        if (error?.code === 'rate_limited' && error.retryAfter)
          retryUntil.current = Date.now() + error.retryAfter * 1000
        setStatus({ state: 'error', error: error?.code ?? 'failed', ...statusOf(saved) })
      } finally {
        running.current = false
        if (again.current) {
          again.current = false
          void runRef.current({ auto: true })
        }
      }
    },
    [current],
  )
  runRef.current = run

  useEffect(() => {
    let alive = true
    ;(async () => {
      const probe = await probeVault(vault.current)
      if (!alive) return
      if (!probe.ok) return setStatus({ state: 'unavailable', reason: probe.reason })
      secrets.current = await readSyncSecrets(vault.current).catch(() => null)
      if (!alive) return
      if (!secrets.current) return setStatus({ state: 'off' })
      setStatus({ state: 'idle', ...statusOf(secrets.current) })
      void run({ auto: true })
    })()
    return () => {
      alive = false
    }
  }, [run])

  const [syncConfig, setSyncConfig] = useState({ debounceMs: AFTER_EDIT, pollMs: INTERVAL })
  const syncConfigRef = useRef(syncConfig)
  syncConfigRef.current = syncConfig

  useEffect(() => {
    if (status.state !== 'idle' && status.state !== 'error') return
    const timer = setInterval(() => void run({ auto: true }), syncConfig.pollMs)
    return () => clearInterval(timer)
  }, [run, status.state, syncConfig.pollMs])

  // Sync when returning to foreground or back online, and flush when leaving/hiding the app.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' || document.visibilityState === 'hidden')
        void run({ auto: true })
    }
    const onPageHide = () => void run({ auto: true })
    const onOnline = () => void run({ auto: true })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('online', onOnline)
    }
  }, [run])

  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    const saved = secrets.current
    if (!status.account?.email || !saved?.server || !saved?.token) {
      setIsAdmin(false)
      return
    }
    let cancelled = false
    void fetchAccountProfile({ server: saved.server, token: saved.token }).then((profile) => {
      if (cancelled) return
      setIsAdmin(Boolean(profile?.isAdmin))
      if (profile?.keyBackup === false && saved.publicKey && saved.privateKey)
        void saveKeyBackup({
          ...saved,
          key: fromBase64(saved.key),
          privateKey: fromBase64(saved.privateKey),
        }).catch(() => {})
      if (profile?.syncConfig) {
        setSyncConfig({
          debounceMs: Number(profile.syncConfig.debounceMs) || AFTER_EDIT,
          pollMs: Number(profile.syncConfig.pollMs) || INTERVAL,
        })
      }
    })
    return () => {
      cancelled = true
    }
  }, [status.server, status.account?.email])

  return {
    status,
    sharedDrafts: drafts,
    sharedDraftKey: (spaceId, id) =>
      sharedDraftKey(status.server, status.account?.email, spaceId, id),
    shared: shared.current,
    sharedLists,
    isAdmin,
    run,
    /** Call when notes change; syncs once things are quiet for a while. */
    scheduleAfterEdit: useCallback(() => {
      clearTimeout(live.current.timer)
      live.current.timer = setTimeout(
        () => void run({ auto: true }),
        syncConfigRef.current.debounceMs,
      )
    }, [run]),
    invoke,
    /** Account calls (ADR 0024). Each returns a session; nothing is saved yet. */
    signUp,
    signIn,
    recover: recoverAccount,
    /** Ends a session that was never saved (the person went back from the preview). */
    discard: (session) => signOut(session),
    /** Checks the session and the key and returns the first-sync preview; saves nothing. */
    async preview({ server, token, key }) {
      const client = createClient({ server, token })
      return previewFirstSync({ client, key, local: localNotes(current.current) })
    },
    /** Saves the session in the vault (replacing an old key, if any) and syncs. */
    async connect({ server, token, key, email, name, publicKey, privateKey }) {
      const previous = secrets.current
      const value = {
        server,
        token,
        key: toBase64(key),
        email,
        name,
        ...(publicKey && privateKey
          ? {
              publicKey,
              privateKey: typeof privateKey === 'string' ? privateKey : toBase64(privateKey),
            }
          : {}),
      }
      await writeSyncSecrets(vault.current, value)
      secrets.current = value
      drafts.keepAccount(server, email)
      retryUntil.current = 0
      if (previous && remoteOf(previous) !== remoteOf(value)) forgetCopies()
      if (previous?.email) void signOut({ server: previous.server, token: previous.token })
      await run()
    },
    /** Returns a shared-spaces API client when signed in with an account, or null. */
    spacesClient() {
      const saved = secrets.current
      if (!saved?.server || !saved?.token || !saved?.email) return null
      return createSpacesClient({ server: saved.server, token: saved.token })
    },
    /** The spaces of the account; `onCopy` receives the last known ones while the server answers. */
    async listSpaces(onCopy) {
      const saved = secrets.current
      const cache = cacheOf(saved)
      void cache.spaces().then((spaces) => spaces && secrets.current === saved && onCopy(spaces))
      const spaces = await createSpacesClient(saved).listSpaces()
      void cache.saveSpaces(spaces)
      return spaces
    },
    listSharedNotes(spaceId) {
      return withSharedNotes(spaceId, listSharedNotes)
    },
    /** Reads the notes of a space for the library; the previous list stays while it loads. */
    async loadSharedNotes(spaceId) {
      const saved = secrets.current
      let answered = false
      changeSharedList(spaceId, ({ items }) => ({ items }))
      const copying = fromCopy(spaceId, async (context) =>
        listedNotes(await listSharedNotes(context), context.space),
      ).then((copy) => {
        if (copy && !answered)
          changeSharedList(spaceId, (list) => (list.items ? list : { ...list, items: copy }))
      })
      try {
        const items = await withSharedNotes(spaceId, async (context) => {
          const { history, cache } = context
          const onListed = (ids, hashes) => void cache.prune(spaceId, ids, hashes.add(history))
          return listedNotes(await listSharedNotes({ ...context, onListed }), context.space)
        })
        answered = true
        changeSharedList(spaceId, () => ({ items }))
      } catch (cause) {
        const lost = accessLost(cause)
        if (lost) answered = true
        else await copying
        if (secrets.current === saved)
          changeSharedList(spaceId, ({ items }) => ({
            items: lost ? undefined : items,
            error: sharedError(cause),
          }))
      }
    },
    readSharedNote(spaceId, id, cached) {
      return withSharedNotes(
        spaceId,
        async (context) =>
          openedNote(await readSharedNote({ ...context, id, cached }), context.space, id),
        (client) => client.getNote(id),
      )
    },
    /** The last copy of a note read or listed in this device, or null. */
    copyOfSharedNote(spaceId, id) {
      return fromCopy(spaceId, async (context) =>
        openedNote(await readSharedNote({ ...context, id }), context.space, id),
      )
    },
    saveSharedNote: saveShared,
    async publishSharedNote(spaceId, note) {
      await withSharedNotes(spaceId, (context) => {
        if (!['owner', 'editor'].includes(context.space.role)) throw new SyncError('forbidden')
        const adapter = imageAdapter(live.current.invoke)
        return publishSharedNote({ ...context, note, readImage: (name) => adapter?.read(name) })
      })
      changeSharedItem(spaceId, { id: note.id, name: note.name, body: note.body })
    },
    /** Returns an admin API client when signed in with an account, or null. */
    adminClient() {
      const saved = secrets.current
      if (!saved?.server || !saved?.token || !saved?.email) return null
      const auth = { server: saved.server, token: saved.token }
      return {
        overview: () => fetchAdminOverview(auth),
        createInvite: (label) => createAdminInvite({ ...auth, label }),
        replaceInvite: (hash) => replaceAdminInvite({ ...auth, hash }),
        revokeInvite: (hash) => revokeAdminInvite({ ...auth, hash }),
        revokeAccountSessions: (accountId) => revokeAccountSessions({ ...auth, accountId }),
        deleteAccount: (accountId) => deleteAccount({ ...auth, accountId }),
        updateSettings: (settings) => updateAdminSettings({ ...auth, settings }),
      }
    },
    /** Returns the account's ECDH P-256 key pair when available, or null. */
    accountKeys() {
      const saved = secrets.current
      if (!saved?.publicKey || !saved?.privateKey) return null
      return {
        publicKey: saved.publicKey,
        privateKey: fromBase64(saved.privateKey),
      }
    },
    /** Returns current vault credentials for short-lived QR device pairing. */
    exportPairingCredentials() {
      const saved = secrets.current
      if (!saved?.server || !saved?.token || !saved?.key) return null
      return {
        server: saved.server,
        token: saved.token,
        key: saved.key,
        email: saved.email ?? '',
        name: saved.name ?? '',
        ...(saved.publicKey && saved.privateKey
          ? { publicKey: saved.publicKey, privateKey: saved.privateKey }
          : {}),
      }
    },
    /** Signs in again with the password to create or recover the shared-space keys. */
    async activateSpaceKeys(password) {
      const saved = secrets.current
      if (!saved?.server || !saved?.email) throw new SyncError('unauthorized')
      const result = await signIn({ server: saved.server, email: saved.email, password })
      if (!result.publicKey || !result.privateKey) throw new SyncError('not_found')
      await this.connect({ server: saved.server, ...result })
    },
    /** Connects directly using credentials decoded from a pairing QR code. */
    async connectFromPairing({ server, token, key, email, name, publicKey, privateKey }) {
      const keyBytes = typeof key === 'string' ? fromBase64(key) : key
      const previous = secrets.current
      const paired = email ? await pairSession({ server, token }) : token
      const value = {
        server,
        token: paired,
        key: toBase64(keyBytes),
        email,
        name,
        ...(publicKey && typeof privateKey === 'string' ? { publicKey, privateKey } : {}),
      }
      await writeSyncSecrets(vault.current, value)
      secrets.current = value
      drafts.keepAccount(server, email)
      retryUntil.current = 0
      if (previous && remoteOf(previous) !== remoteOf(value)) forgetCopies()
      if (previous?.email && previous.token !== token)
        void signOut({ server: previous.server, token: previous.token })
      await run()
    },
    /** Lists active devices/sessions logged into the current account. */
    async listSessions() {
      const saved = secrets.current
      if (!saved?.server || !saved?.token || !saved?.email) return []
      return fetchSessions({ server: saved.server, token: saved.token })
    },
    /** Revokes a specific session by ID; signs out locally when revoking the current device. */
    async revokeSession(sessionId, { current = false } = {}) {
      const saved = secrets.current
      if (!saved?.server || !saved?.token || !saved?.email) return
      if (current) {
        await this.disconnect()
        return
      }
      await revokeSession({ server: saved.server, token: saved.token, sessionId })
    },
    async disconnect() {
      const saved = secrets.current
      clearTimeout(live.current.timer)
      retryUntil.current = 0
      // Last chance to send shared drafts, which leave the device with the account.
      await Promise.race([sendSharedDrafts(), new Promise((done) => setTimeout(done, 5000))])
      await vault.current.delete()
      secrets.current = null
      drafts.keepAccount()
      forgetCopies()
      setStatus({ state: 'off' })
      if (saved?.email) void signOut({ server: saved.server, token: saved.token })
    },
  }
}
