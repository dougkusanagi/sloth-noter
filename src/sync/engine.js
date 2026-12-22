// Sync engine for notes (ADR 0018). Pure apart from the client: it reads the local
// notes and the saved state and returns what to apply. The caller must save `apply`
// and `state` together, or a later push could overwrite the remote text.
//
// payload: { name, body, group?, trashed } — the encrypted part of a note.
// state:   { cursor, bases: { [id]: { revision, payload | null } }, blobs: { [src]: sha256 } }
//          — local only. `blobs` remembers uploaded envelopes so an image is never re-encrypted.
// images:  optional { read(src) → bytes | null, write(src, bytes) } for files under assets/.
//          The encrypted payload then carries `images: { [src]: sha256 }`.

import { decryptBlob, decryptNote, encryptBlob, encryptNote } from './crypto.js'
import { mergeLines } from './merge.js'
import { SyncError } from './client.js'
import { frontmatterEnd } from '../frontmatter.js'
import { normalizeImageSource } from '../markdown-model.js'

const ATTEMPTS = 3

export const emptyState = () => ({ cursor: null, bases: {}, blobs: {} })

// Local image files referenced by a note: `assets/...` in Markdown links or HTML.
const ASSET = /(?:^|[(\s"'=])(?:\.\/)?(assets\/[A-Za-z0-9._%-]+)/g
export const assetReferences = (body) =>
  [...new Set([...body.matchAll(ASSET)].map((match) => normalizeImageSource(match[1])))].sort()
// A manifest names plain files under assets/ only: the receiving device refuses anything else.
const PLAIN_ASSET = /^assets\/[A-Za-z0-9_%-][A-Za-z0-9._%-]*$/

const same = (a, b) =>
  Boolean(a) &&
  Boolean(b) &&
  a.name === b.name &&
  a.body === b.body &&
  (a.group ?? null) === (b.group ?? null) &&
  Boolean(a.trashed) === Boolean(b.trashed)

/** Picks the changed side; when both changed differently, `fallback` decides. */
function pick(base, ours, theirs, fallback) {
  if (ours === theirs || theirs === base) return { value: ours }
  if (ours === base) return { value: theirs }
  return { value: fallback, conflict: true }
}

function splitLead(text) {
  const fmEnd = frontmatterEnd(text)
  const frontmatter = text.slice(0, fmEnd)
  const afterFm = text.slice(fmEnd)
  const titleMatch = /^# [ \t]*[^\n]*/.exec(afterFm)
  if (!titleMatch) return { frontmatter, title: null, rest: afterFm }
  const end = titleMatch[0].length
  const rest = afterFm[end] === '\n' ? afterFm.slice(end + 1) : afterFm.slice(end)
  return { frontmatter, title: titleMatch[0], rest }
}

function conflictBlock(oursLines, theirsLines, labels) {
  return [
    `**${labels.conflict} — ${labels.ours}:**`,
    ...oursLines,
    `**${labels.conflict} — ${labels.theirs}:**`,
    ...theirsLines,
    `**${labels.end}**`,
  ]
}

function renderBody(base, ours, theirs, labels) {
  const b = base === null || base === undefined ? null : splitLead(base)
  const o = splitLead(ours)
  const t = splitLead(theirs)
  if (o.frontmatter || t.frontmatter || o.title !== null || t.title !== null) {
    const fm = pick(b ? b.frontmatter : o.frontmatter, o.frontmatter, t.frontmatter, o.frontmatter)
    const title = pick(b ? b.title : null, o.title, t.title, o.title)
    const keptTitle = title.value ?? o.title ?? t.title
    const result = mergeLines(b ? b.rest : null, o.rest, t.rest)
    const bodyChunks = [...result.chunks]
    const leadOurs = [
      ...(fm.conflict && o.frontmatter ? [o.frontmatter.trimEnd()] : []),
      ...(title.conflict && o.title ? [o.title] : []),
    ]
    const leadTheirs = [
      ...(fm.conflict && t.frontmatter ? [t.frontmatter.trimEnd()] : []),
      ...(title.conflict && t.title ? [t.title] : []),
    ]
    let lines = []
    if (leadOurs.length || leadTheirs.length) {
      if (bodyChunks[0]?.conflict) {
        const first = bodyChunks.shift()
        lines.push(
          ...conflictBlock(
            [...leadOurs, ...first.conflict.ours],
            [...leadTheirs, ...first.conflict.theirs],
            labels,
          ),
        )
      } else {
        lines.push(...conflictBlock(leadOurs, leadTheirs, labels))
      }
    }
    lines.push(
      ...bodyChunks.flatMap((chunk) =>
        chunk.lines
          ? chunk.lines
          : conflictBlock(chunk.conflict.ours, chunk.conflict.theirs, labels),
      ),
    )
    const restText = lines.join('\n')
    const hasRest = Boolean(restText || o.rest || t.rest)
    const body =
      fm.value +
      (keptTitle !== null ? (hasRest ? `${keptTitle}\n${restText}` : keptTitle) : restText)
    return { body, conflict: Boolean(result.conflict || title.conflict || fm.conflict) }
  }
  const result = mergeLines(base, ours, theirs)
  const lines = result.chunks.flatMap((chunk) =>
    chunk.lines ? chunk.lines : conflictBlock(chunk.conflict.ours, chunk.conflict.theirs, labels),
  )
  return { body: lines.join('\n'), conflict: result.conflict }
}

export function mergePayload(base, ours, theirs, labels) {
  const body = renderBody(base.body, ours.body, theirs.body, labels)
  const name = pick(base.name, ours.name, theirs.name, ours.name)
  const group = pick(
    base.group ?? null,
    ours.group ?? null,
    theirs.group ?? null,
    ours.group ?? null,
  )
  // Trash moves conflict only as "one side restored": keep the note visible.
  const trashed = pick(Boolean(base.trashed), Boolean(ours.trashed), Boolean(theirs.trashed), false)
  const payload = { name: name.value, body: body.body, trashed: trashed.value }
  if (group.value !== null) payload.group = group.value
  return { payload, conflict: body.conflict || name.conflict || group.conflict }
}

/**
 * local: [{ id, payload }] for every note, trashed ones included; notes deleted for
 * good are absent. labels: { conflict, end, ours, theirs } in the person's language.
 */
export async function runSync({
  client,
  key,
  local,
  state,
  labels,
  images = null,
  deferConflicts = false,
  newId = () => crypto.randomUUID(),
}) {
  const working = new Map(local.map((note) => [note.id, note.payload]))
  const bases = { ...state.bases }
  const blobs = { ...state.blobs }
  const pendingConflicts = { ...(state.conflicts ?? {}) }
  let cursor = state.cursor
  const upsert = new Map()
  const remove = new Set()
  const conflicts = new Set(Object.keys(pendingConflicts))
  const result = (error, retryAfter) => ({
    apply: { upsert: [...upsert].map(([id, payload]) => ({ id, payload })), remove: [...remove] },
    state: {
      cursor,
      bases,
      blobs,
      ...(Object.keys(pendingConflicts).length ? { conflicts: pendingConflicts } : {}),
    },
    conflicts: [...conflicts],
    ...(error ? { error } : {}),
    ...(retryAfter ? { retryAfter } : {}),
  })
  const set = (id, payload) => {
    working.set(id, payload)
    upsert.set(id, payload)
    remove.delete(id)
  }
  const drop = (id) => {
    working.delete(id)
    upsert.delete(id)
    remove.add(id)
  }

  // Every image of a received note is downloaded and verified before the note is applied.
  async function download(manifest = {}) {
    if (!images) return
    for (const [src, sha] of Object.entries(manifest)) {
      if (!PLAIN_ASSET.test(src) || !/^[0-9a-f]{64}$/.test(sha))
        throw new SyncError('invalid_image')
      if (blobs[src] === sha) continue
      const sealed = await client.getBlob(sha)
      if (!sealed) throw new SyncError('missing_image')
      await images.write(src, await decryptBlob(key, src, sealed, sha))
      blobs[src] = sha
    }
  }

  // Images go up before the revision that references them; a missing file, or one whose
  // name other devices refuse, is left out so it never blocks their sync.
  async function upload(body) {
    const manifest = {}
    if (!images) return manifest
    for (const src of assetReferences(body)) {
      if (!PLAIN_ASSET.test(src)) continue
      if (!blobs[src]) {
        const bytes = await images.read(src)
        if (!bytes) continue
        const sealed = await encryptBlob(key, src, bytes)
        await client.putBlob(sealed.sha256, sealed.bytes)
        blobs[src] = sealed.sha256
      }
      manifest[src] = blobs[src]
    }
    return manifest
  }

  async function receive(id) {
    const remote = await client.getNote(id)
    if (!remote) return
    let theirs = null
    if (!remote.deleted) {
      const { images: manifest, ...payload } = await decryptNote(key, id, remote.envelope)
      await download(manifest)
      theirs = payload
    }
    const ours = working.get(id)
    const base = bases[id]?.payload ?? null
    // A new remote revision reopens the question; it is only pending again if it conflicts.
    const pending = pendingConflicts[id]
    if (pending) {
      delete pendingConflicts[id]
      conflicts.delete(id)
    }
    if (!theirs) {
      if (ours && !same(ours, base)) {
        // Edited here (or restored from a backup, without a base) and deleted there: the
        // text survives as a new note.
        const copy = newId()
        drop(id)
        set(copy, ours)
        conflicts.add(copy)
      } else if (ours) drop(id)
    } else if (!ours || same(ours, base) || same(ours, theirs)) {
      set(id, theirs)
    } else {
      // While a conflict waits, `base` is a remote version this device never merged. The last
      // text both sides had in common tells whether either version would be lost.
      const common = base ?? { name: ours.name, body: null }
      const merged = mergePayload(
        pending ? { ...common, body: pending.base } : common,
        ours,
        theirs,
        labels,
      )
      if (merged.conflict && deferConflicts) {
        pendingConflicts[id] = {
          base: pending ? pending.base : (base?.body ?? null),
          ours: ours.body,
          theirs: theirs.body,
          oursName: ours.name,
          theirsName: theirs.name,
          remoteRevision: remote.revision,
          detectedAt: Date.now(),
        }
        conflicts.add(id)
      } else {
        set(id, merged.payload)
        if (merged.conflict) conflicts.add(id)
      }
    }
    bases[id] = { revision: remote.revision, payload: theirs }
  }

  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      for (;;) {
        const page = await client.changes(cursor)
        for (const change of page.changes)
          if (bases[change.id]?.revision !== change.revision) await receive(change.id)
        cursor = page.cursor
        if (!page.hasMore) break
      }
      let stale = false
      let quota = false
      for (const [id, payload] of working) {
        if (pendingConflicts[id]) continue
        const base = bases[id]
        if (base && same(payload, base.payload)) continue
        let images
        try {
          images = await upload(payload.body)
        } catch (error) {
          // The server is at its free limit: this note waits, the others still go.
          if (error?.code !== 'quota_exceeded') throw error
          quota = true
          continue
        }
        const sealed = await encryptNote(key, id, { ...payload, images })
        const sent = await client.putNote(id, base ? base.revision : null, {
          ...sealed,
          deleted: false,
        })
        if (sent.conflict) {
          // Someone else wrote first: fetch that revision now, even if the feed moved on.
          stale = true
          await receive(id)
        } else bases[id] = { revision: sent.revision, payload }
      }
      for (const [id, base] of Object.entries(bases)) {
        if (working.has(id)) continue
        // Deleted for good on this device: there is nothing left to decide.
        delete pendingConflicts[id]
        conflicts.delete(id)
        if (!base.payload) continue
        const sent = await client.putNote(id, base.revision, {
          hash: '0'.repeat(64),
          deleted: true,
          envelope: null,
        })
        if (sent.conflict) {
          // Someone else wrote first: fetch that revision now, even if the feed moved on.
          stale = true
          await receive(id)
        } else bases[id] = { revision: sent.revision, payload: null }
      }
      if (quota) return result('quota_exceeded')
      if (!stale) return result()
    }
    return result('busy')
  } catch (error) {
    // A wrong key or a changed envelope is not a SyncError: report it as a failure.
    if (error instanceof SyncError) return result(error.code, error.retryAfter)
    return result(error?.name === 'OperationError' ? 'wrong_key' : 'failed')
  }
}

/** What a first sync would do, before anything is sent or changed. */
export async function previewFirstSync({ client, key, local }) {
  const remote = new Map()
  let cursor = null
  for (;;) {
    const page = await client.changes(cursor)
    for (const change of page.changes) remote.set(change.id, change)
    cursor = page.cursor
    if (!page.hasMore) break
  }
  const live = [...remote.values()].filter((change) => !change.deleted)
  const names = new Map()
  for (const change of live) {
    const note = await client.getNote(change.id)
    if (note && !note.deleted)
      names.set(change.id, (await decryptNote(key, change.id, note.envelope)).name)
  }
  const localIds = new Set(local.map((note) => note.id))
  const remoteNames = new Set([...names].filter(([id]) => !localIds.has(id)).map(([, n]) => n))
  return {
    download: live.filter((change) => !localIds.has(change.id)).length,
    upload: local.filter((note) => !remote.has(note.id)).length,
    sameName: local
      .filter((note) => !remote.has(note.id) && remoteNames.has(note.payload.name))
      .map((note) => note.payload.name),
  }
}
