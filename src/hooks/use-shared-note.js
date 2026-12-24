import { useEffect, useMemo, useReducer, useRef } from 'react'
import { accessLost, sharedError } from '../sync/shared-errors.js'
import { headingFileName } from '../notes.js'

// Editors write straight into the note; each pause saves against the revision they
// started from, so a concurrent change stops the autosave instead of overwriting it.
const SAVE_DELAY = 800
const IDLE = { error: null, message: '', saving: false, saved: false }

export const sharedNoteId = ({ spaceId, id }) => 'shared:' + JSON.stringify([spaceId, id])

/** The note as the editor sees it: same fields as a personal note, plus what the space adds. */
function noteView(key, read, draft) {
  if (!read) return null
  const editable = read.role === 'owner' || (read.role === 'editor' && !read.readers?.length)
  const body = draft?.source ?? read.body
  return {
    id: key,
    name: draft ? (headingFileName(body) ?? read.name) : read.name,
    body,
    revision: draft?.revision ?? read.revision,
    readOnly: !editable || Boolean(draft?.conflict),
    shared: {
      spaceName: read.spaceName,
      owner: read.role === 'owner',
      editable,
      readers: read.readers,
      members: read.members,
    },
  }
}

/**
 * One open note of a shared space. `target` is `{ spaceId, id }`, or null when a personal note is
 * open. Access is checked again on each open; the last copy read, also from a previous session,
 * shows meanwhile (ADR 0067).
 * Texts and states live in `sync.shared`, and what was not sent yet in `sync.sharedDrafts`, kept on
 * the device (ADR 0063), so neither switching notes nor closing the app loses it.
 */
export function useSharedNote(sync, target) {
  const { notes, states } = sync.shared
  const drafts = sync.sharedDrafts
  const [, render] = useReducer((count) => count + 1, 0)
  const [attempt, retry] = useReducer((count) => count + 1, 0)
  const key = target ? sharedNoteId(target) : null
  const draftKey = target ? sync.sharedDraftKey(target.spaceId, target.id) : null
  const syncRef = useRef(sync)
  syncRef.current = sync
  const openKey = useRef(key)
  openKey.current = key
  const stateOf = (at) => states.get(at) ?? IDLE
  function patch(at, change) {
    states.set(at, { ...stateOf(at), ...change })
    render()
  }

  async function flush(at, note) {
    const stored = syncRef.current.sharedDraftKey(note.spaceId, note.id)
    const pending = drafts.get(stored)
    if (!pending || pending.conflict || stateOf(at).saving) return
    patch(at, { saving: true, message: '' })
    try {
      const sent = await drafts.send(
        stored,
        async ({ source, revision }) =>
          (await syncRef.current.saveSharedNote(note.spaceId, note.id, { revision, body: source }))
            .revision,
      )
      const read = notes.get(at)
      if (sent && read)
        notes.set(at, {
          ...read,
          revision: sent.revision,
          body: sent.source,
          name: headingFileName(sent.source) ?? read.name,
        })
      patch(at, { saving: false, saved: true })
      // Typed while saving, and the note was left before the next pause.
      if (openKey.current !== at) void flush(at, note)
    } catch (cause) {
      patch(at, { saving: false, message: cause?.code === 'conflict' ? '' : sharedError(cause) })
    }
  }
  const flushRef = useRef(flush)
  flushRef.current = flush
  const targetRef = useRef(target)
  targetRef.current = target

  const { error, message, saving, saved } = stateOf(key)
  const draft = draftKey ? drafts.get(draftKey) : undefined
  const conflict = Boolean(draft?.conflict)
  const read = key ? notes.get(key) : undefined

  useEffect(() => {
    if (!draft || !read || saving || conflict || message) return
    const timer = setTimeout(() => flushRef.current(key, targetRef.current), SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [key, draft, read, saving, conflict, message])
  useEffect(() => {
    if (!key) return
    const left = targetRef.current
    drafts.open.add(draftKey)
    return () => {
      drafts.open.delete(draftKey)
      void flushRef.current(key, left)
    }
  }, [key, draftKey, drafts])

  // Reads the note again. A save that finished meanwhile is newer than this answer.
  function load(at, note, before) {
    let active = true
    let known = before
    const copying = before
      ? null
      : syncRef.current.copyOfSharedNote(note.spaceId, note.id).then((copy) => {
          if (!active || !copy || notes.has(at)) return
          known = copy
          notes.set(at, copy)
          patch(at, { error: null })
        })
    syncRef.current.readSharedNote(note.spaceId, note.id, before).then(
      (next) => {
        if (!active || notes.get(at) !== known) return
        notes.set(at, next)
        patch(at, { error: null })
      },
      async (cause) => {
        // Without the server, the copy is still good to read.
        if (!accessLost(cause)) await copying
        if (!active) return
        const lost = !known || accessLost(cause)
        if (lost) active = false
        patch(at, lost ? { error: sharedError(cause) } : { message: sharedError(cause) })
      },
    )
    return () => {
      active = false
    }
  }
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    if (key) return loadRef.current(key, targetRef.current, notes.get(key))
  }, [key, attempt, notes])
  // Reuse the personal sync schedule. A draft always keeps its original revision.
  const lastSync = useRef(sync.status.at)
  useEffect(() => {
    if (lastSync.current === sync.status.at) return
    lastSync.current = sync.status.at
    // The server answers again: a save that failed is retried without asking.
    if (draft && message && !saving) {
      void flushRef.current(key, targetRef.current)
      return
    }
    if (!key || !read || draft || saving || sync.status.state !== 'idle' || document.hidden) return
    return loadRef.current(key, targetRef.current, read)
  }, [sync.status.at, sync.status.state, key, read, draft, message, saving])

  const note = useMemo(() => (error ? null : noteView(key, read, draft)), [key, read, draft, error])
  return {
    note,
    error,
    message,
    saving: saving || Boolean(draft && !message && !conflict),
    saved,
    conflict,
    /** Text kept on this device of a note that can no longer be read. */
    keptDraft: error ? draft?.source : undefined,
    /** The note as of now, also inside a callback created before the last edit. */
    current: () => (key ? noteView(key, notes.get(key), drafts.get(draftKey)) : null),
    edit(body) {
      const now = noteView(key, notes.get(key), drafts.get(draftKey))
      if (!now || now.readOnly || now.body === body) return
      drafts.set(draftKey, { source: body, revision: now.revision })
      patch(key, { saved: false, message: '' })
    },
    save: () => flush(key, target),
    /** After a failed save or read; keeps the text not sent yet. */
    retry() {
      patch(key, { message: '', error: null })
      if (drafts.get(draftKey) && notes.has(key) && !error) void flush(key, target)
      else retry()
    },
    /** Reads the current version, dropping what was not saved. */
    reload() {
      drafts.delete(draftKey)
      patch(key, IDLE)
      retry()
    },
    async restrict(member, restricted) {
      patch(key, { message: '' })
      try {
        await sync.spacesClient().restrict(target.spaceId, target.id, member.accountId, restricted)
        const now = notes.get(key)
        const others = now.readers.filter((id) => id !== member.accountId)
        notes.set(key, { ...now, readers: restricted ? [...others, member.accountId] : others })
        render()
      } catch (cause) {
        patch(key, { message: sharedError(cause) })
      }
    },
  }
}
