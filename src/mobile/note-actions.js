import {
  createNoteDocument,
  renameNoteDocument,
  setNoteGroupDocument,
  togglePinnedNote,
  updateNoteBody,
} from '../document-mutations.js'
import { externalNote } from '../external-notes.js'
import { moveToTrash, restoreFromTrash, uniqueName } from '../notes.js'

export function newMobileNote(document, title = '', id = crypto.randomUUID(), body = null) {
  return createNoteDocument(document, { id, title, body, prepend: true }).document
}

export function updateMobileNote(document, id, body) {
  return updateNoteBody(document, id, body)
}

export function renameMobileNote(document, id, proposed) {
  return renameNoteDocument(document, id, proposed, { strict: true })
}

// Turns the text of a Markdown or plain-text file into a new note at the top of the list.
// Without a level-1 heading, the file name becomes the title, so the text is never renamed.
export function importMobileNote(document, fileName, text, id = crypto.randomUUID()) {
  const stem =
    String(fileName ?? '')
      .replace(/^.*[\\/]/, '')
      .replace(/\.(md|markdown|txt)$/i, '')
      .replace(/[\r\n]/g, ' ')
      .trim() || 'Nota'
  const clean = text.replace(/\r\n/g, '\n')
  const body = /^#\s+\S/.test(clean) ? clean : `# ${stem}\n\n${clean}`
  return createNoteDocument(document, { id, name: `${stem}.md`, body, prepend: true }).document
}

// Opens a file from another app in place (ADR 0055): the note keeps writing to that file.
// The same file opened again reuses its note, and follows the file when there is no local
// edit waiting; with a waiting edit the note is kept and the next save reports the conflict.
export function openExternalMobileNote(document, { name, uri, text }, id = crypto.randomUUID()) {
  const existing = document.notes.find((note) => note.external?.path === uri)
  if (existing) {
    const clean = existing.body === existing.external.seen
    const notes =
      clean && existing.body !== text
        ? document.notes.map((note) =>
            note.id === existing.id
              ? {
                  ...note,
                  body: text,
                  revision: note.revision + 1,
                  external: { ...note.external, seen: text },
                }
              : note,
          )
        : document.notes
    return {
      ...document,
      notes,
      openIds: document.openIds.includes(existing.id)
        ? document.openIds
        : [...document.openIds, existing.id],
      activeId: existing.id,
    }
  }
  const label = String(name ?? '').trim() || 'nota.md'
  const note = {
    ...externalNote({
      id,
      name: uniqueName(document.notes, label),
      path: uri,
      contents: text,
      label,
    }),
    createdAt: Date.now(),
    modifiedAt: Date.now(),
  }
  return {
    ...document,
    notes: [note, ...document.notes],
    openIds: [...document.openIds, id],
    activeId: id,
  }
}

// Actions on several notes selected in the list (long press, then tap to add more).

/** Pins every note in `ids`, or unpins them all when `pinned` is false. */
export function pinMobileNotes(document, ids, pinned) {
  return ids.reduce(
    (doc, id) =>
      doc.notes.some((note) => note.id === id) && (doc.pinnedIds ?? []).includes(id) !== pinned
        ? togglePinnedNote(doc, id)
        : doc,
    document,
  )
}

/** Moves the notes to `group` (undefined: no group). Files opened in place keep their place. */
export function groupMobileNotes(document, ids, group) {
  return ids.reduce((doc, id) => {
    const note = doc.notes.find((item) => item.id === id)
    return note && !note.external ? setNoteGroupDocument(doc, id, group) : doc
  }, document)
}

/** Moves the notes to the trash. Returns the document and what undo needs to restore. */
export function trashMobileNotes(document, ids, now = Date.now()) {
  const trashed = ids.filter((id) => document.notes.some((note) => note.id === id))
  const pinned = trashed.filter((id) => (document.pinnedIds ?? []).includes(id))
  const next = trashed.reduce((doc, id) => moveToTrash(doc, id, now), document)
  return { document: next, trashed, pinned }
}

/** Undoes trashMobileNotes for the notes still in the trash, keeping their pins. */
export function restoreMobileNotes(document, { trashed, pinned }) {
  const back = trashed.filter((id) => document.trash.some((entry) => entry.note.id === id))
  const restored = [...back].reverse().reduce((doc, id) => restoreFromTrash(doc, id), document)
  const pins = pinned.filter((id) => back.includes(id) && !(restored.pinnedIds ?? []).includes(id))
  return pins.length
    ? { ...restored, pinnedIds: [...(restored.pinnedIds ?? []), ...pins] }
    : restored
}
