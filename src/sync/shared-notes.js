import { SyncError } from './client.js'
import { decryptBlob, decryptNote, encryptBlob, encryptNote } from './crypto.js'
import { bytesDataUrl, IMAGE_TYPES, isChangelogImage } from '../images.js'
import { imageReferences, normalizeImageSource, replaceImageSource } from '../markdown-model.js'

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

const asset = /^assets\/[A-Za-z0-9_%-][A-Za-z0-9._%-]*$/

async function imageBytes(body, readImage) {
  const images = new Map()
  for (const { src } of imageReferences(body)) {
    const name = normalizeImageSource(src)
    if (isChangelogImage(name) || /^(https?:|data:)/i.test(name) || images.has(name)) continue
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

export async function listSharedNotes({ client, key, previousKeys = [] }) {
  const revisions = new Map()
  let cursor
  for (;;) {
    const page = await client.changes(cursor)
    for (const entry of page.changes) revisions.set(entry.id, entry)
    if (!page.hasMore) break
    cursor = page.cursor
  }
  const notes = []
  for (const [id, revision] of revisions) {
    if (revision.deleted) continue
    const remote = await client.getNote(id)
    if (!remote || remote.deleted) continue
    const {
      note: { name, trashed },
    } = await openSharedNote([key, ...previousKeys], id, remote.envelope)
    if (!trashed) notes.push({ id, name })
  }
  return notes.sort((a, b) => a.name.localeCompare(b.name))
}

export async function readSharedNote({ client, key, previousKeys = [], id }) {
  const remote = await client.getNote(id)
  if (!remote || remote.deleted) throw new SyncError('not_found')
  const {
    key: noteKey,
    note: { name, body, images, trashed },
  } = await openSharedNote([key, ...previousKeys], id, remote.envelope)
  if (trashed) throw new SyncError('not_found')
  let text = body
  for (const { src } of imageReferences(body)) {
    const path = normalizeImageSource(src)
    if (isChangelogImage(path) || /^(https?:|data:)/i.test(path)) continue
    const sha = images?.[path]
    const sealed =
      asset.test(path) && IMAGE_TYPES.test(path) && /^[a-f0-9]{64}$/.test(sha)
        ? await client.getBlob(sha)
        : null
    if (!sealed) throw new SyncError('missing_image')
    text = replaceImageSource(
      text,
      src,
      bytesDataUrl(await decryptBlob(noteKey, path, sealed, sha), path),
    )
  }
  return { name, body: text }
}
