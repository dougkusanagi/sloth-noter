import { SyncError } from './client.js'
import { decryptBlob, decryptNote, encryptBlob, encryptNote } from './crypto.js'
import {
  addSharedImage,
  bytesDataUrl,
  hasSharedImage,
  IMAGE_TYPES,
  isChangelogImage,
} from '../images.js'
import { imageReferences, normalizeImageSource } from '../markdown-model.js'
import { headingFileName } from '../notes.js'
import { noteCover } from '../note-cover.js'
import { noteTitleImage } from '../note-icon.js'

async function openSharedNote(keys, id, envelope) {
  for (const key of keys) {
    try {
      return { key, note: await decryptNote(key, id, envelope) }
    } catch (error) {
      if (error.name !== 'OperationError') throw error
    }
  }
  throw new SyncError('failed')
}

// Few requests at a time: a large space must not take every connection of the app.
const PARALLEL = 6
async function mapParallel(items, action) {
  const results = []
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const at = next++
      results[at] = await action(items[at])
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker))
  return results
}

const external = (path) => isChangelogImage(path) || /^(https?:|data:)/i.test(path)
const asset = /^assets\/[A-Za-z0-9_%-][A-Za-z0-9._%-]*$/

async function imageBytes(body, readImage) {
  const images = new Map()
  for (const { src } of imageReferences(body)) {
    const name = normalizeImageSource(src)
    if (external(name) || images.has(name)) continue
    if (!asset.test(name) || !IMAGE_TYPES.test(name)) throw new SyncError('missing_image')
    const bytes = await readImage(name)
    if (!bytes?.length) throw new SyncError('missing_image')
    images.set(name, bytes)
  }
  return images
}

export async function publishSharedNote({ client, key, previousKeys = [], note, readImage }) {
  const payload = { name: note.name, body: note.body, trashed: false }
  const attachments = await imageBytes(payload.body, readImage)
  const images = {}
  const existing = await client.getNote(note.id)
  if (existing && !existing.deleted) {
    const { note: previous, key: previousKey } = await openSharedNote(
      [key, ...previousKeys],
      note.id,
      existing.envelope,
    )
    if (previous.name !== payload.name || previous.body !== payload.body || previous.trashed)
      throw new SyncError('shared_note_exists')
    if (Object.keys(previous.images ?? {}).length !== attachments.size)
      throw new SyncError('shared_note_exists')
    for (const [name, bytes] of attachments) {
      const sha = previous.images?.[name]
      const sealed = /^[a-f0-9]{64}$/.test(sha) ? await client.getBlob(sha) : null
      const old = sealed && (await decryptBlob(previousKey, name, sealed, sha))
      if (!old || old.length !== bytes.length || old.some((byte, index) => byte !== bytes[index]))
        throw new SyncError('shared_note_exists')
    }
    return
  }
  if (existing) throw new SyncError('shared_note_exists')
  for (const [name, bytes] of attachments) {
    const sealed = await encryptBlob(key, name, bytes)
    await client.putBlob(sealed.sha256, sealed.bytes)
    images[name] = sealed.sha256
  }
  const sealed = await encryptNote(key, note.id, { ...payload, images })
  const result = await client.putNote(note.id, null, { ...sealed, deleted: false })
  if (result?.conflict || !result?.revision) throw new SyncError('shared_note_exists')
}

/** Decrypts one image of a note into memory, where the editor and the list find it. */
async function openImage(client, key, images, src) {
  const path = normalizeImageSource(src)
  if (external(path) || hasSharedImage(path)) return
  const sha = images?.[path]
  const sealed =
    asset.test(path) && IMAGE_TYPES.test(path) && /^[a-f0-9]{64}$/.test(sha)
      ? await client.getBlob(sha)
      : null
  if (!sealed) throw new SyncError('missing_image')
  addSharedImage(path, bytesDataUrl(await decryptBlob(key, path, sealed, sha), path))
}

/** Order of the notes of a space; the ones that cannot be opened go last. */
export const bySharedName = (a, b) =>
  !a.name - !b.name || (a.name ?? '').localeCompare(b.name ?? '')

/** `onListed` receives the ids and image hashes the space uses, for whoever keeps a copy. */
export async function listSharedNotes({ client, key, previousKeys = [], onListed }) {
  const revisions = new Map()
  let cursor
  for (;;) {
    const page = await client.changes(cursor)
    for (const entry of page.changes) revisions.set(entry.id, entry)
    if (!page.hasMore) break
    cursor = page.cursor
  }
  const present = [...revisions.values()].filter(({ deleted }) => !deleted)
  void client.saveListing?.(present)
  const hashes = new Set()
  const notes = await mapParallel(present, async ({ id, revision }) => {
    const remote = await (client.getNoteAt?.(id, revision) ?? client.getNote(id))
    if (!remote || remote.deleted) return null
    try {
      const {
        key: noteKey,
        note: { name, body, images, trashed },
      } = await openSharedNote([key, ...previousKeys], id, remote.envelope)
      for (const sha of Object.values(images ?? {})) hashes.add(sha)
      if (trashed) return null
      // The list shows the cover and the title image, like the personal notes.
      for (const src of [noteCover(body)?.url, noteTitleImage(body)?.src])
        if (src) await openImage(client, noteKey, images, src).catch(() => {})
      return { id, name, body }
    } catch {
      // One note this device cannot open must not hide the others.
      return { id, name: null }
    }
  })
  onListed?.(new Set(present.map(({ id }) => id)), hashes)
  return notes.filter(Boolean).sort(bySharedName)
}

/** `remote` is the answer for the note, when it was already asked for. */
export async function readSharedNote({
  client,
  key,
  previousKeys = [],
  id,
  cached,
  remote: asked,
}) {
  const remote = await (asked ?? client.getNote(id))
  if (!remote || remote.deleted) throw new SyncError('not_found')
  if (cached && cached.revision === remote.revision) return cached
  const {
    key: noteKey,
    note: { name, body, images, trashed },
  } = await openSharedNote([key, ...previousKeys], id, remote.envelope)
  if (trashed) throw new SyncError('not_found')
  await mapParallel(imageReferences(body), ({ src }) => openImage(client, noteKey, images, src))
  return { name, body, revision: remote.revision }
}

/**
 * Writes a note over the revision it was read from. `trashed` hides the note from everyone in the
 * space, or brings it back. Images added since the last revision are read from this device.
 */
export async function saveSharedNote({
  client,
  key,
  previousKeys = [],
  space,
  id,
  revision,
  body,
  trashed = false,
  readImage = () => null,
  remote: asked,
}) {
  if (
    space.role !== 'owner' &&
    (space.role !== 'editor' || space.readers?.some((r) => r.noteId === id))
  )
    throw new SyncError('forbidden')
  const remote = await (asked ?? client.getNote(id))
  if (!remote || remote.deleted) throw new SyncError('conflict')
  const { note, key: oldKey } = await openSharedNote([key, ...previousKeys], id, remote.envelope)
  if (remote.revision !== revision) {
    // The same change already arrived: its answer was lost before reaching this device.
    if (note.body === body && Boolean(note.trashed) === trashed)
      return { revision: remote.revision, name: note.name }
    throw new SyncError('conflict')
  }
  const images = {}
  for (const { src } of imageReferences(body)) {
    const path = normalizeImageSource(src)
    if (external(path) || Object.hasOwn(images, path)) continue
    if (!asset.test(path) || !IMAGE_TYPES.test(path)) throw new SyncError('missing_image')
    const sha = note.images?.[path]
    if (/^[a-f0-9]{64}$/.test(sha) && oldKey === key) {
      images[path] = sha
      continue
    }
    const blob = sha && (await client.getBlob(sha))
    const bytes = blob
      ? await decryptBlob(oldKey, path, blob, sha)
      : !sha && (await readImage(path))
    if (!bytes?.length) throw new SyncError('missing_image')
    const sealed = await encryptBlob(key, path, bytes)
    await client.putBlob(sealed.sha256, sealed.bytes)
    images[path] = sealed.sha256
  }
  // As in the personal notes, the name follows the title.
  const name = body === note.body ? note.name : (headingFileName(body) ?? note.name)
  const sealed = await encryptNote(key, id, { ...note, name, body, images, trashed })
  const result = await client.putNote(id, revision, { ...sealed, deleted: false })
  if (!result?.revision) throw new SyncError('conflict')
  return { revision: result.revision, name }
}
