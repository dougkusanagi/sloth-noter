import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encryptBlob, encryptNote, generateKeyBytes } from './sync/crypto.js'
import { sharedCache } from './sync/shared-cache.js'
import { listSharedNotes, readSharedNote } from './sync/shared-notes.js'

function memoryStorage() {
  const entries = new Map()
  return {
    entries,
    get: async (key) => entries.get(key),
    set: async (key, value) => void entries.set(key, value),
    delete: async (key) => void entries.delete(key),
    keys: async () => [...entries.keys()],
  }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

/** A space with `count` notes; the first one has an image. Counts requests. */
async function space(count) {
  const key = generateKeyBytes()
  const asked = []
  const blob = await encryptBlob(key, 'assets/a.png', Uint8Array.of(1, 2))
  const notes = new Map()
  const write = async (id, revision, body, images = {}) =>
    notes.set(id, {
      id,
      revision,
      deleted: false,
      ...(await encryptNote(key, id, { name: `${id}.md`, body, trashed: false, images })),
    })
  await write('n0', 1, '# n0\n\n![a](assets/a.png)', { 'assets/a.png': blob.sha256 })
  for (let at = 1; at < count; at++) await write(`n${at}`, 1, `# n${at}\n\nsegredo`)
  let open = 0
  const peak = { requests: 0 }
  const client = {
    changes: async () => ({ changes: [...notes.values()].map((n) => ({ ...n })), hasMore: false }),
    async getNote(id) {
      asked.push(id)
      peak.requests = Math.max(peak.requests, ++open)
      await settle()
      open--
      return notes.get(id) ?? null
    },
    getBlob: async (sha) => (asked.push('blob'), sha === blob.sha256 ? blob.bytes : null),
  }
  return { key, client, asked, peak, notes, write }
}

test('a listing asks only for the notes that changed and runs a few requests at once', async () => {
  const { key, client, asked, peak, write } = await space(12)
  const online = sharedCache(memoryStorage(), 'ana').online(client, 's')
  assert.equal((await listSharedNotes({ client: online, key })).length, 12)
  assert.equal(asked.length, 12)
  assert.equal(peak.requests, 6)
  await settle()
  asked.length = 0
  await write('n3', 2, '# Novo')
  const listed = await listSharedNotes({ client: online, key })
  assert.deepEqual(asked, ['n3'])
  assert.equal(listed.find(({ id }) => id === 'n3').body, '# Novo')
})

test('the copy opens notes and images without the server, and is kept encrypted', async () => {
  const { key, client, asked } = await space(2)
  const storage = memoryStorage()
  const cache = sharedCache(storage, 'ana')
  const online = cache.online(client, 's')
  await listSharedNotes({ client: online, key })
  await readSharedNote({ client: online, key, id: 'n0' })
  await settle()
  asked.length = 0
  const offline = cache.offline('s')
  assert.equal((await listSharedNotes({ client: offline, key })).length, 2)
  assert.match((await readSharedNote({ client: offline, key, id: 'n0' })).body, /assets\/a\.png/)
  assert.deepEqual(asked, [])
  assert.doesNotMatch(JSON.stringify([...storage.entries]), /segredo/)
  await assert.rejects(() => listSharedNotes({ client: cache.offline('other'), key }))
  // Another account finds nothing.
  await assert.rejects(() =>
    listSharedNotes({ client: sharedCache(storage, 'bia').offline('s'), key }),
  )
})

test('the copy forgets removed notes, lost spaces and accounts that left', async () => {
  const { key, client } = await space(2)
  const storage = memoryStorage()
  let active = true
  const cache = sharedCache(storage, 'ana', () => active)
  const online = cache.online(client, 's')
  await listSharedNotes({ client: online, key })
  await readSharedNote({ client: online, key, id: 'n0' })
  await settle()
  await cache.prune('s', new Set(['n1']), new Set())
  const offline = cache.offline('s')
  assert.equal(await offline.getNote('n0'), null)
  assert.ok(await offline.getNote('n1'))
  assert.ok(![...storage.entries.keys()].some((entry) => entry.includes('blob|')))
  await cache.saveSpaces([{ id: 'other' }])
  assert.equal(await offline.getNote('n1'), null)
  storage.entries.clear()
  active = false
  await listSharedNotes({ client: online, key })
  await settle()
  assert.equal(storage.entries.size, 0)
})

test('without storage the app still reads from the server', async () => {
  const { key, client } = await space(2)
  const online = sharedCache(null, 'ana').online(client, 's')
  assert.equal((await listSharedNotes({ client: online, key })).length, 2)
})
