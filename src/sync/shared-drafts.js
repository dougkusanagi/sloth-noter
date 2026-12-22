const PREFIX = 'sloth:shared-draft:'

export const sharedDraftKey = (server, email, spaceId, id) =>
  JSON.stringify([server, email, spaceId, id])

/**
 * Text of shared notes not yet on the server (ADR 0063). Each draft keeps the revision it started
 * from, and is stored on the device until it is sent, so closing the app does not lose it. With no
 * storage (or a full one), drafts still live in memory.
 */
export function createSharedDrafts(storage) {
  const drafts = new Map()
  const sending = new Map()
  const attempt = (action) => {
    try {
      return action()
    } catch {
      return undefined
    }
  }
  const stored = attempt(() =>
    Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((name) =>
      name.startsWith(PREFIX),
    ),
  )
  for (const name of stored ?? []) {
    const draft = attempt(() => JSON.parse(storage.getItem(name)))
    if (typeof draft?.source === 'string') drafts.set(name.slice(PREFIX.length), draft)
  }

  const store = {
    /** Notes on screen: their own view sends the draft and shows the result. */
    open: new Set(),
    get: (key) => drafts.get(key),
    set(key, draft) {
      drafts.set(key, draft)
      attempt(() => storage.setItem(PREFIX + key, JSON.stringify(draft)))
    },
    delete(key) {
      drafts.delete(key)
      attempt(() => storage.removeItem(PREFIX + key))
    },
    /** Drops the drafts of every other account; with no account, drops them all. */
    keepAccount(server, email) {
      for (const key of [...drafts.keys()]) {
        const [draftServer, draftEmail] = JSON.parse(key)
        if (draftServer !== server || draftEmail !== email) store.delete(key)
      }
    },
    /** Drafts to send in the background: closed notes, without a conflict to resolve. */
    waiting: () =>
      [...drafts]
        .filter(([key, draft]) => !draft.conflict && !store.open.has(key))
        .map(([key]) => {
          const [, , spaceId, id] = JSON.parse(key)
          return { key, spaceId, id }
        }),
    /**
     * Sends a draft with `send(draft)`, which returns the new revision. One request per note at a
     * time: a second call joins the first, so the same text is never sent twice. What was typed
     * meanwhile stays as a draft of the new revision.
     */
    send(key, send) {
      if (sending.has(key)) return sending.get(key)
      const pending = drafts.get(key)
      if (!pending || pending.conflict) return Promise.resolve(null)
      const request = (async () => {
        try {
          const revision = await send(pending)
          const latest = drafts.get(key)
          if (latest === pending) store.delete(key)
          else if (latest) store.set(key, { ...latest, revision })
          return { revision, source: pending.source }
        } catch (error) {
          const latest = drafts.get(key)
          if (error?.code === 'conflict' && latest) store.set(key, { ...latest, conflict: true })
          throw error
        } finally {
          sending.delete(key)
        }
      })()
      sending.set(key, request)
      return request
    },
  }
  return store
}
