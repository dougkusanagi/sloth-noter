import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronRight,
  Copy,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Pin,
  Trash2,
  CheckCircle2,
  X,
} from 'lucide-react'
import { noteTasks } from '../tasks.js'
import { notePreview, displayName } from '../note-title.js'
import { noteCover } from '../note-cover.js'
import { noteTitleImage } from '../note-icon.js'
import { NoteCoverBackdrop, NoteTitleThumb } from './note-media.jsx'
import { t } from '../i18n.js'

import { compareNoteSearch, noteSearchResult } from '../note-search.js'
export { matchesNote } from '../note-search.js'

/** Rename field shown in place of a folder's title; Enter or blur commits, Escape cancels. */
function FolderNameInput({ name, onDone }) {
  const [value, setValue] = useState(name)
  const finished = useRef(false)
  const finish = (commit) => {
    if (finished.current) return
    finished.current = true
    onDone(commit ? value : name)
  }
  return (
    <input
      className="folder-name-input"
      autoFocus
      aria-label={t('library.folderNameLabel')}
      value={value}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') finish(true)
        if (event.key === 'Escape') finish(false)
      }}
      onBlur={() => finish(true)}
    />
  )
}

export function NoteList({
  notes,
  groups = [],
  sort = 'recent',
  openFirst = true,
  query,
  activeId,
  previewId = null,
  openIds,
  pinnedIds = [],
  imageVersion = 0,
  onOpen,
  onKeep,
  onSearchOpen,
  onMoveGroup,
  renamingGroup,
  onStartRenameGroup,
  onRenameGroup,
  onTrashGroup,
  onCreateNote,
  onCreateGroup,
  onRenameNote,
  onCopyPathNote,
  onRevealNote,
  onTrashNote,
  onTrashNotes,
  onCompleteNote,
}) {
  const searching = Boolean(query.trim())
  const [menu, setMenu] = useState(null)
  const [drag, setDrag] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const anchorIdRef = useRef(null)
  const dragRef = useRef(null)
  const suppressClick = useRef(false)
  const menuFirst = useRef(null)
  const activeNote = useRef(null)
  const activeName = notes.find((note) => note.id === activeId)?.name

  useEffect(() => {
    const item = activeNote.current
    if (!item) return
    const group = item.closest('details')
    if (group) group.open = true
    const scroller = item.closest('.sidebar-items')
    if (!scroller) return
    const bounds = scroller.getBoundingClientRect()
    const target = item.getBoundingClientRect()
    if (target.top < bounds.top) scroller.scrollTop += target.top - bounds.top
    else if (target.bottom > bounds.bottom) scroller.scrollTop += target.bottom - bounds.bottom
  }, [activeId, activeName, query])

  useEffect(() => {
    const valid = new Set(notes.map((note) => note.id))
    setSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id))
      return next.length === prev.length ? prev : next
    })
  }, [notes])

  useEffect(() => {
    if (!selectedIds.length) return
    const onKey = (event) => {
      if (event.key === 'Escape') setSelectedIds([])
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selectedIds.length])

  useEffect(() => {
    if (!menu) return
    const onPointer = (event) => {
      if (!event.target.closest('.library-context-menu')) setMenu(null)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenu(null)
      }
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    const frame = requestAnimationFrame(() => menuFirst.current?.focus())
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [menu])

  // Pointer-based drag: the desktop webview routes native drag events elsewhere.
  function startDrag(event, id) {
    if (event.button !== 0) return
    suppressClick.current = false
    dragRef.current = { id, x: event.clientX, y: event.clientY, active: false, over: null }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveDrag(event) {
    const state = dragRef.current
    if (!state) return
    if (!state.active) {
      if (Math.hypot(event.clientX - state.x, event.clientY - state.y) < 6) return
      state.active = true
      suppressClick.current = true
      setMenu(null)
    }
    // The list root comes first in the DOM, so the last hit is the innermost folder.
    const root = event.currentTarget.closest('.note-list')
    const hits = [root, ...root.querySelectorAll('[data-drop-group]')].filter((element) => {
      const box = element.getBoundingClientRect()
      return (
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom
      )
    })
    state.over = hits.length ? hits.at(-1).dataset.dropGroup : null
    setDrag({ id: state.id, over: state.over, x: event.clientX, y: event.clientY })
  }
  function endDrag(event, cancelled = false) {
    const state = dragRef.current
    dragRef.current = null
    setDrag(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
    if (cancelled || !state?.active || state.over === null) return
    const movingIds =
      selectedIds.length > 1 && selectedIds.includes(state.id) ? selectedIds : [state.id]
    for (const id of movingIds) {
      const note = notes.find((item) => item.id === id)
      if (note && (groupOf(note) ?? '') !== state.over) onMoveGroup(id, state.over)
    }
  }
  // Notes pointing at a folder that no longer exists are shown loose.
  const groupOf = (note) => (groups.includes(note.group) ? note.group : undefined)

  function openMenu(event, target) {
    event.preventDefault()
    event.stopPropagation()
    setMenu({
      target,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 248)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 200)),
    })
  }
  function runMenu(action) {
    const { target } = menu
    setMenu(null)
    action(target)
  }

  const { shown, loose, visibleGroups, orderedIds } = useMemo(() => {
    const groupOfNote = (note) => (groups.includes(note.group) ? note.group : undefined)
    const tabRank = (id) => {
      if (id === previewId) return Infinity
      const index = openIds.indexOf(id)
      return index < 0 ? Infinity : index
    }
    const nextShown = notes
      .map((note) => ({ note, result: noteSearchResult(note, query) }))
      .filter(({ result }) => !searching || result.matches.length || result.titleMatches.length)
      .sort(
        (a, b) =>
          (searching ? compareNoteSearch(a, b, query) : 0) ||
          (openFirst && !searching ? tabRank(a.note.id) - tabRank(b.note.id) : 0) ||
          (sort === 'alphabetical'
            ? displayName(a.note.name).localeCompare(displayName(b.note.name), undefined, {
                sensitivity: 'base',
                numeric: true,
              })
            : (b.note.modifiedAt ?? 0) - (a.note.modifiedAt ?? 0)),
      )
    const nextLoose = nextShown.filter(({ note }) => !groupOfNote(note))
    const nextVisibleGroups = groups
      .filter((group) => !searching || nextShown.some(({ note }) => groupOfNote(note) === group))
      .sort((a, b) => {
        if (!searching) return 0
        const bestA = nextShown.find(({ note }) => groupOfNote(note) === a)
        const bestB = nextShown.find(({ note }) => groupOfNote(note) === b)
        return bestA && bestB ? compareNoteSearch(bestA, bestB, query) : 0
      })
    const nextOrderedIds = [
      ...nextVisibleGroups.flatMap((group) =>
        nextShown.filter(({ note }) => groupOfNote(note) === group).map(({ note }) => note.id),
      ),
      ...nextLoose.map(({ note }) => note.id),
    ]
    return {
      shown: nextShown,
      loose: nextLoose,
      visibleGroups: nextVisibleGroups,
      orderedIds: nextOrderedIds,
    }
  }, [notes, groups, query, searching, openFirst, openIds, previewId, sort])

  function handleNoteClick(event, note, result) {
    if (event.shiftKey) {
      event.preventDefault()
      const anchor = anchorIdRef.current ?? activeId ?? note.id
      const start = orderedIds.indexOf(anchor)
      const end = orderedIds.indexOf(note.id)
      if (start >= 0 && end >= 0) {
        const [from, to] = start <= end ? [start, end] : [end, start]
        const range = orderedIds.slice(from, to + 1)
        setSelectedIds((prev) =>
          event.ctrlKey || event.metaKey ? [...new Set([...prev, ...range])] : range,
        )
      } else {
        setSelectedIds([note.id])
      }
      return
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      anchorIdRef.current = note.id
      setSelectedIds((prev) =>
        prev.includes(note.id) ? prev.filter((id) => id !== note.id) : [...prev, note.id],
      )
      return
    }
    anchorIdRef.current = note.id
    if (selectedIds.length) setSelectedIds([])
    if (searching && result.matches.length) onSearchOpen(note.id, query.trim())
    else onOpen(note.id)
  }

  function trashSelectedNotes() {
    if (!selectedIds.length) return
    const ids = [...selectedIds]
    setSelectedIds([])
    if (onTrashNotes) onTrashNotes(ids)
    else ids.forEach((id) => onTrashNote(id))
  }

  const renderNote = ({ note, result }) => {
    const preview = notePreview(note.body)
    const cover = noteCover(note.body)
    const titleImage = noteTitleImage(note.body)
    const pinned = pinnedIds.includes(note.id)
    const selected = selectedIds.includes(note.id)
    return (
      <div
        className="note-list-row"
        key={note.id}
        data-dragging={drag?.id === note.id || undefined}
      >
        <button
          ref={note.id === activeId ? activeNote : undefined}
          className="note-item"
          title={pinned ? `${note.name} · ${t('tabs.pinned')}` : note.name}
          aria-label={
            pinned ? `${displayName(note.name)} · ${t('tabs.pinned')}` : displayName(note.name)
          }
          aria-current={note.id === activeId ? 'page' : undefined}
          aria-selected={selected || undefined}
          data-open={openIds.includes(note.id) || undefined}
          data-pinned={pinned || undefined}
          data-selected={selected || undefined}
          onPointerDown={(event) => startDrag(event, note.id)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={(event) => endDrag(event, true)}
          onClickCapture={(event) => {
            if (!suppressClick.current) return
            suppressClick.current = false
            event.preventDefault()
            event.stopPropagation()
          }}
          onClick={(event) => handleNoteClick(event, note, result)}
          onDoubleClick={() => onKeep(note.id)}
          onContextMenu={(event) => openMenu(event, { type: 'note', id: note.id })}
        >
          {cover?.url && <NoteCoverBackdrop src={cover.url} version={imageVersion} />}
          <span className="note-title">
            {pinned && <Pin size={12} className="note-pin-icon" aria-hidden="true" />}
            {titleImage?.src && (
              <NoteTitleThumb
                src={titleImage.src}
                version={imageVersion}
                className="note-title-thumb"
              />
            )}
            <span className="note-title-text">{displayName(note.name)}</span>
          </span>
          {result.snippet ? (
            <span className="note-preview note-search-snippet">
              {result.snippet.before}
              <mark>{result.snippet.hit}</mark>
              {result.snippet.after}
            </span>
          ) : (
            preview && <span className="note-preview">{preview}</span>
          )}
          {searching && result.matches.length > 0 && (
            <span className="note-search-count">
              {t(result.matches.length === 1 ? 'library.matches.one' : 'library.matches', {
                count: result.matches.length,
              })}
            </span>
          )}
        </button>
        {onTrashNote && (
          <button
            type="button"
            className="library-remove"
            title={t('menu.trashMove')}
            aria-label={t('desk.trash', { name: displayName(note.name) })}
            onClick={() => onTrashNote(note.id)}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    )
  }

  if (!loose.length && !visibleGroups.length)
    return (
      <div
        className="note-list"
        data-drop-group=""
        onContextMenu={(e) => openMenu(e, { type: 'empty' })}
      >
        <p className="sidebar-empty">{t('library.noResults')}</p>
        {contextMenu()}
      </div>
    )

  function contextMenu() {
    if (!menu) return null
    const { target } = menu
    const group =
      target.type === 'group'
        ? target.name
        : target.type === 'note'
          ? groupOf(notes.find((note) => note.id === target.id) ?? {})
          : undefined
    const items = [
      [FilePlus, t('menu.newNote'), () => onCreateNote(group)],
      [FolderPlus, t('library.newFolder'), () => onCreateGroup()],
    ]
    if (target.type === 'note') {
      const bulkTarget = selectedIds.length > 1 && selectedIds.includes(target.id)
      if (bulkTarget) {
        items.push(
          null,
          [
            Trash2,
            t('library.trashSelected', { count: selectedIds.length }),
            () => trashSelectedNotes(),
          ],
          [X, t('library.clearSelection'), () => setSelectedIds([])],
        )
      } else {
        items.push(
          null,
          [Pencil, t('library.rename'), () => onRenameNote(target.id)],
          ...(onCopyPathNote
            ? [[Copy, t('library.copyPath'), () => onCopyPathNote(target.id)]]
            : []),
          ...(onRevealNote
            ? [[FolderOpen, t('library.revealInFiles'), () => onRevealNote(target.id)]]
            : []),
          ...(noteTasks(notes.find((note) => note.id === target.id)?.body ?? '').length
            ? [[CheckCircle2, t('completed.complete'), () => onCompleteNote(target.id)]]
            : []),
          [Trash2, t('library.trash'), () => onTrashNote(target.id)],
        )
      }
    }
    if (target.type === 'group')
      items.push(
        null,
        [Pencil, t('library.renameFolder'), () => onStartRenameGroup(target.name)],
        [Trash2, t('library.trashFolder'), () => onTrashGroup(target.name)],
      )
    return createPortal(
      <div
        className="tab-context-menu library-context-menu"
        role="menu"
        aria-label={t('library.menu')}
        style={{ left: menu.x, top: menu.y }}
        onKeyDown={(event) => {
          const buttons = [...event.currentTarget.querySelectorAll('button')]
          const index = buttons.indexOf(document.activeElement)
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            buttons[
              (index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length
            ]?.focus()
          }
        }}
      >
        {items.map((item, index) =>
          item ? (
            <button
              key={item[1]}
              ref={index === 0 ? menuFirst : undefined}
              type="button"
              role="menuitem"
              onClick={() => runMenu(item[2])}
            >
              {(() => {
                const Icon = item[0]
                return <Icon size={15} aria-hidden="true" />
              })()}
              <span>{item[1]}</span>
            </button>
          ) : (
            <div className="table-context-menu-separator" key={index} />
          ),
        )}
      </div>,
      document.body,
    )
  }

  return (
    <div
      className="note-list"
      data-drop-group=""
      data-dragging={drag ? '' : undefined}
      data-drop-over={
        (drag?.over === '' && groupOf(notes.find((note) => note.id === drag.id) ?? {})) || undefined
      }
      onContextMenu={(event) => openMenu(event, { type: 'empty' })}
    >
      {selectedIds.length > 0 && (
        <div
          className="note-batch-bar"
          role="toolbar"
          aria-label={t('library.selectedCount', { count: selectedIds.length })}
        >
          <span className="note-batch-count">
            {t('library.selectedCount', { count: selectedIds.length })}
          </span>
          <div className="note-batch-actions">
            <button
              type="button"
              className="button quiet note-batch-btn"
              title={t('library.trashSelected', { count: selectedIds.length })}
              onClick={trashSelectedNotes}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="button quiet note-batch-btn"
              title={t('library.clearSelection')}
              onClick={() => setSelectedIds([])}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {visibleGroups.map((group) => {
        const members = shown.filter(({ note }) => groupOf(note) === group)
        return (
          <details
            className="note-group"
            key={group}
            open
            data-drop-group={group}
            data-drop-over={drag?.over === group || undefined}
            onContextMenu={(event) => openMenu(event, { type: 'group', name: group })}
          >
            <summary>
              {renamingGroup === group ? (
                <>
                  <ChevronRight className="folder-chevron" size={13} aria-hidden="true" />
                  <Folder className="folder-icon" size={14} aria-hidden="true" />
                  <FolderNameInput name={group} onDone={(name) => onRenameGroup(group, name)} />
                </>
              ) : (
                <>
                  <ChevronRight className="folder-chevron" size={13} aria-hidden="true" />
                  <Folder className="folder-icon" size={14} aria-hidden="true" />
                  <span className="folder-name">{group}</span>
                  <span className="count">{members.length}</span>
                </>
              )}
            </summary>
            {members.map(renderNote)}
          </details>
        )
      })}
      {loose.map(renderNote)}
      {contextMenu()}
      {drag &&
        createPortal(
          <div className="note-drag-ghost" style={{ left: drag.x, top: drag.y }}>
            <FileText size={14} aria-hidden="true" />
            <span>{displayName(notes.find((note) => note.id === drag.id)?.name ?? '')}</span>
          </div>,
          document.body,
        )}
    </div>
  )
}
