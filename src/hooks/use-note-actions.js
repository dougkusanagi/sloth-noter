import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import { t } from '../i18n.js'
import {
  isDiscardableEmptyNote,
  moveToTrash,
  purgeFromTrash,
  restoreFromTrash,
  uniqueName,
} from '../notes.js'
import { createNoteDocument, renameNoteDocument } from '../document-mutations.js'
import { isExternalNote } from '../external-notes.js'
import { documentChanges } from '../search-scope.js'
import { resolvedTasks, toggleTask } from '../tasks.js'
import { setTaskDate } from '../task-dates.js'

// Note actions shared by the screens: open, create, close, rename, trash and jump to tasks.
export function useNoteActions({
  data,
  current,
  commit,
  noteHistory,
  mode,
  setMode,
  palette,
  closePalette,
  active,
  ask,
  editorRef,
  visualRef,
  setSidebarSection,
  onOpen,
}) {
  const [previewId, setPreviewId] = useState(null)
  const closedTabs = useRef([])

  function focusEditor() {
    if (mode === 'source') editorRef.current?.focus({ preventScroll: true })
    else visualRef.current?.focus()
  }
  function openNote(id) {
    onOpen?.()
    const old = current.current
    commit({
      ...old,
      openIds: old.openIds.includes(id) ? old.openIds : [...old.openIds, id],
      activeId: id,
      preferences: window.matchMedia('(max-width: 600px)').matches
        ? { ...old.preferences, sidebarVisible: false }
        : old.preferences,
    })
    if (mode === 'reading') setMode('visual')
    if (palette) closePalette()
    setTimeout(focusEditor, 0)
  }

  /**
   * Opens a note from the library in a preview tab: the next note opened this way takes
   * its place, so browsing does not pile up tabs. Editing or double-clicking keeps it.
   */
  function previewNote(id) {
    const old = current.current
    if (old.openIds.includes(id)) return openNote(id)
    onOpen?.()
    const replace =
      previewId && old.openIds.includes(previewId) && !old.pinnedIds?.includes(previewId)
    commit({
      ...old,
      openIds: replace
        ? old.openIds.map((item) => (item === previewId ? id : item))
        : [...old.openIds, id],
      activeId: id,
      preferences: window.matchMedia('(max-width: 600px)').matches
        ? { ...old.preferences, sidebarVisible: false }
        : old.preferences,
    })
    setPreviewId(id)
    if (mode === 'reading') setMode('visual')
  }
  function keepNote(id) {
    if (id === previewId) setPreviewId(null)
    if (!current.current.openIds.includes(id)) openNote(id)
  }

  function createNote(name = 'new note.md', body = '', group = undefined, selection = undefined) {
    const blank = !body
    const { note, document: next } = createNoteDocument(current.current, {
      name,
      body,
      group,
    })
    flushSync(() => {
      commit(next)
      if (mode === 'reading') setMode('visual')
      if (palette) closePalette()
    })
    focusEditor()
    const range = selection ?? (blank ? { from: 2, to: note.body.split('\n')[0].length } : null)
    if (range) {
      if (mode === 'source') editorRef.current?.setSelectionRange(range.from, range.to)
      else visualRef.current?.dispatch({ selection: { anchor: range.from, head: range.to } })
    }
  }

  function closeTab(id) {
    const old = current.current
    if (!old.openIds.includes(id) || old.pinnedIds?.includes(id)) return
    if (id === previewId) setPreviewId(null)
    const note = old.notes.find((item) => item.id === id)
    const openIds = old.openIds.filter((item) => item !== id)
    const notes =
      note && isDiscardableEmptyNote(note) ? old.notes.filter((item) => item.id !== id) : old.notes
    if (note)
      closedTabs.current.push({
        id,
        index: old.openIds.indexOf(id),
        discarded: notes.includes(note) ? null : note,
      })
    commit({
      ...old,
      notes,
      openIds,
      activeId: old.activeId === id ? (openIds.at(-1) ?? null) : old.activeId,
    })
  }
  function reopenTab() {
    while (closedTabs.current.length) {
      const entry = closedTabs.current.pop()
      const old = current.current
      if (old.openIds.includes(entry.id) || old.trash.some(({ note }) => note.id === entry.id))
        continue
      const note = old.notes.find((note) => note.id === entry.id) ?? entry.discarded
      if (!note) continue
      const openIds = [...old.openIds]
      openIds.splice(Math.max(old.pinnedIds?.length ?? 0, entry.index), 0, note.id)
      commit({
        ...old,
        notes: old.notes.some((item) => item.id === note.id)
          ? old.notes
          : [...old.notes, { ...note, name: uniqueName(old.notes, note.name) }],
        openIds,
        activeId: note.id,
      })
      setTimeout(focusEditor, 0)
      return
    }
  }
  function selectAdjacentTab(direction) {
    const { openIds, activeId } = current.current
    if (!openIds.length) return
    const index = openIds.indexOf(activeId)
    openNote(openIds[(index + direction + openIds.length) % openIds.length])
  }

  async function renameNote(id = active?.id) {
    const note = data.notes.find((item) => item.id === id)
    if (!note) return
    if (isExternalNote(note)) {
      toast.info(t('external.noRename'))
      return
    }
    const proposed = (
      await ask({ kind: 'prompt', label: t('dialog.renameLabel'), initial: note.name })
    )?.trim()
    if (!proposed || proposed === note.name) return
    const result = renameNoteDocument(current.current, id, proposed, { strict: false })
    if (result.error === 'error.nameExists') {
      await ask({ kind: 'confirm', single: true, message: t('error.nameExists') })
      return
    }
    if (result.document) commit(result.document)
  }
  function deleteNote(id = active?.id) {
    const note = current.current.notes.find((item) => item.id === id)
    if (!note) return
    commit(moveToTrash(current.current, id, Date.now()))
    toast(t('toast.movedToTrash', { name: note.name }), {
      action: {
        label: t('board.undo'),
        onClick: () => restoreNote(id),
      },
    })
  }
  function deleteNotes(ids) {
    const unique = [...new Set(ids)].filter((id) =>
      current.current.notes.some((item) => item.id === id),
    )
    if (!unique.length) return
    if (unique.length === 1) {
      deleteNote(unique[0])
      return
    }
    const now = Date.now()
    let next = current.current
    for (const id of unique) next = moveToTrash(next, id, now)
    commit(next)
    toast(t('toast.movedToTrashMany', { count: unique.length }), {
      action: {
        label: t('board.undo'),
        onClick: () => {
          let restored = current.current
          for (const id of unique) restored = restoreFromTrash(restored, id)
          commit(restored)
          if (mode === 'reading') setMode('visual')
          setSidebarSection('notes')
        },
      },
    })
  }
  async function completeNote(id) {
    const note = current.current.notes.find((item) => item.id === id)
    if (!note || note.completedAt) return
    const tasks = resolvedTasks(note.body, current.current.notes)
    if (!tasks.length) return
    const pending = tasks.filter((task) => !task.done && task.status !== 'canceled').length
    if (
      pending &&
      !(await ask({
        kind: 'confirm',
        message: t('completed.pending', { count: pending }),
        confirmLabel: t('completed.complete'),
      }))
    )
      return
    const old = current.current
    const openIds = old.openIds.filter((item) => item !== id)
    commit({
      ...old,
      notes: old.notes.map((item) =>
        item.id === id ? { ...item, completedAt: Date.now() } : item,
      ),
      openIds,
      pinnedIds: (old.pinnedIds ?? []).filter((item) => item !== id),
      activeId: old.activeId === id ? (openIds.at(-1) ?? null) : old.activeId,
    })
  }
  function reopenNote(id) {
    const old = current.current
    commit({
      ...old,
      notes: old.notes.map((item) => {
        if (item.id !== id) return item
        const note = { ...item }
        delete note.completedAt
        return note
      }),
    })
    setSidebarSection('notes')
  }
  function restoreNote(id) {
    commit(restoreFromTrash(current.current, id))
    if (mode === 'reading') setMode('visual')
    setSidebarSection('notes')
  }
  async function purgeNote(id) {
    const note = data.trash.find((entry) => entry.note.id === id)?.note
    if (!note) return
    const confirmed = await ask({
      kind: 'confirm',
      message: t('dialog.purge', { name: note.name }),
      confirmLabel: t('dialog.purgeConfirm'),
    })
    if (confirmed) commit(purgeFromTrash(current.current, id))
  }
  async function emptyTrash() {
    const count = current.current.trash.length
    if (!count) return
    const confirmed = await ask({
      kind: 'confirm',
      message: t('trash.emptyConfirm', { count }),
      confirmLabel: t('trash.emptyAll'),
    })
    if (!confirmed) return
    commit(
      current.current.trash.reduce(
        (document, entry) => purgeFromTrash(document, entry.note.id),
        current.current,
      ),
    )
  }

  function editNoteTask(noteId, edit) {
    const note = current.current.notes.find((item) => item.id === noteId)
    if (!note || edit(note.body) === note.body) return
    const view = visualRef.current
    if (mode === 'visual' && active?.id === noteId && view) {
      view.dispatch({
        changes: documentChanges(note.body, edit(note.body)),
        userEvent: 'tarefa',
      })
      return
    }
    noteHistory.record(note, note.body, edit(note.body), 'tarefa')
    commit({
      ...current.current,
      notes: current.current.notes.map((item) =>
        item.id === noteId ? { ...item, body: edit(item.body), revision: item.revision + 1 } : item,
      ),
    })
  }
  const toggleNoteTask = (noteId, mark) => editNoteTask(noteId, (body) => toggleTask(body, mark))
  const setNoteTaskDate = (noteId, mark, kind, iso) =>
    editNoteTask(noteId, (body) => setTaskDate(body, mark, kind, iso))
  function jumpToTask(noteId, offset) {
    openNote(noteId)
    if (offset === null) return
    setTimeout(() => {
      if (mode === 'source' && editorRef.current) {
        editorRef.current.focus()
        editorRef.current.setSelectionRange(offset, offset)
      } else if (visualRef.current) {
        visualRef.current.dispatch({
          selection: { anchor: offset },
          scrollIntoView: true,
        })
        visualRef.current.focus()
      }
    }, 0)
  }

  return {
    previewId,
    setPreviewId,
    focusEditor,
    openNote,
    previewNote,
    keepNote,
    createNote,
    closeTab,
    reopenTab,
    selectAdjacentTab,
    renameNote,
    deleteNote,
    deleteNotes,
    completeNote,
    reopenNote,
    restoreNote,
    purgeNote,
    emptyTrash,
    editNoteTask,
    toggleNoteTask,
    setNoteTaskDate,
    jumpToTask,
  }
}
