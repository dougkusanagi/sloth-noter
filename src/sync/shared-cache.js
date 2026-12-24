// Local copy of the shared spaces (ADR 0067), so a note opens before the server answers. It holds
// the answers as they came: notes, images and keys stay encrypted, and are opened with the
// private key kept in the platform vault.
const DATABASE = 'sloth-shared-spaces'
const STORE = 'answers'

const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

/** Key-value storage in IndexedDB. */
export function indexedStorage(factory = globalThis.indexedDB) {
  let opening
  const store = async (mode) => {
    opening ??= (() => {
      const request = factory.open(DATABASE, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE)
      return settled(request)
    })()
    return (await opening).transaction(STORE, mode).objectStore(STORE)
  }
  return {
    get: async (key) => settled((await store('readonly')).get(key)),
    set: async (key, value) => settled((await store('readwrite')).put(value, key)),
    delete: async (key) => settled((await store('readwrite')).delete(key)),
    keys: async () => settled((await store('readonly')).getAllKeys()),
    clear: async () => settled((await store('readwrite')).clear()),
  }
}

/**
 * The copy of one account. It only speeds things up: a storage failure reads as "nothing kept".
 * `active` turns false when the account leaves, so a late answer is not written back.
 */
export function sharedCache(storage, account, active = () => true) {
  const prefix = JSON.stringify(account) + '|'
  const quiet = (work) => work().catch(() => undefined)
  const get = (key) => quiet(async () => storage.get(prefix + key))
  const set = (key, value) => quiet(async () => active() && storage.set(prefix + key, value))
  const remove = (key) => quiet(async () => storage.delete(prefix + key))
  const removeWhere = (test) =>
    quiet(async () => {
      for (const key of await storage.keys())
        if (key.startsWith(prefix) && test(key.slice(prefix.length))) await storage.delete(key)
    })
  const at = (kind, spaceId, id = '') => `${kind}|${spaceId}|${id}`

  return {
    spaces: () => get('spaces'),
    async saveSpaces(spaces) {
      await set('spaces', spaces)
      const ids = new Set(spaces.map(({ id }) => id))
      await removeWhere((key) => key !== 'spaces' && !ids.has(key.split('|')[1]))
    },
    space: (spaceId) => get(at('space', spaceId)),
    saveSpace: (spaceId, space) => set(at('space', spaceId), space),
    forgetSpace: (spaceId) => removeWhere((key) => key.split('|')[1] === spaceId),

    /** Drops the notes and images a complete listing of the space no longer mentions. */
    async prune(spaceId, noteIds, hashes) {
      await removeWhere((key) => {
        const [kind, space, id] = key.split('|')
        if (space !== spaceId) return false
        return (kind === 'note' && !noteIds.has(id)) || (kind === 'blob' && !hashes.has(id))
      })
    },

    /** The space client, keeping what it reads. Images never change, so a kept one is not asked again. */
    online(client, spaceId) {
      return {
        ...client,
        async getNote(id) {
          const note = await client.getNote(id)
          if (note && !note.deleted) void set(at('note', spaceId, id), note)
          else void remove(at('note', spaceId, id))
          return note
        },
        /** For listings, which already know the current revision. */
        async getNoteAt(id, revision) {
          const kept = await get(at('note', spaceId, id))
          return kept?.revision === revision ? kept : this.getNote(id)
        },
        async putNote(id, revision, body) {
          const result = await client.putNote(id, revision, body)
          if (result?.revision)
            void set(at('note', spaceId, id), { ...body, id, revision: result.revision })
          return result
        },
        async getBlob(sha) {
          const kept = await get(at('blob', spaceId, sha))
          if (kept) return kept
          const bytes = await client.getBlob(sha)
          if (bytes) void set(at('blob', spaceId, sha), bytes)
          return bytes
        },
        saveListing: (changes) => set(at('listing', spaceId), changes),
      }
    },

    /** The same reads, answered only by the copy. */
    offline(spaceId) {
      const getNote = async (id) => (await get(at('note', spaceId, id))) ?? null
      return {
        getNote,
        getNoteAt: getNote,
        getBlob: async (sha) => (await get(at('blob', spaceId, sha))) ?? null,
        async changes() {
          const changes = await get(at('listing', spaceId))
          if (!changes) throw new Error('no copy of this space')
          return { changes, hasMore: false }
        },
      }
    },
  }
}
