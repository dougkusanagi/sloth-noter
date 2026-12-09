import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Archive,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Columns3,
  Ellipsis,
  EyeOff,
  GripVertical,
  ListChecks,
  Plus,
  Search,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react'
import { toast } from 'sonner'
import { addBoardTask, setCardStatus, setCardText } from '../task-board.js'
import {
  addBoardColumn,
  applyTaskStatusChange,
  boardColumns,
  materializeBoardColumns,
  moveCardToColumn,
  renameBoardColumn,
  reorderBoardColumns,
} from '../task-note.js'
import { archiveClosedTasks } from '../task-archive.js'
import { openTaskMenu } from '../editor/task-menu.js'
import { plain } from './tasks-library.jsx'
import { TaskDateBadge } from './task-date-badge.jsx'
import { taskDate, taskDueState } from '../task-dates.js'
import { taskSettings } from '../tasks.js'
import { currentLanguage, t } from '../i18n.js'
import {
  adjacentColumnIndex,
  classifyBoardCardSwipe,
  classifyBoardColumnSwipe,
} from '../mobile/board-gestures.js'
import { triggerHaptic } from '../mobile/haptics.js'

const DONE_PREVIEW_LIMIT = 8
const cardId = (mark) => `card:${mark}`
const colId = (title) => `col:${title}`

/** Inline editor for a card's text: Enter saves, Shift+Enter is not a new line, Escape cancels. */
function CardEditor({ text, onSave, onCancel }) {
  const [value, setValue] = useState(text)
  const cancelled = useRef(false)
  return (
    <textarea
      className="board-card-input"
      autoFocus
      rows={Math.min(6, Math.max(1, Math.ceil(value.length / 32)))}
      aria-label={t('board.editLabel')}
      value={value}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setValue(event.target.value.replace(/\n/g, ' '))}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          cancelled.current = true
          onCancel()
        }
      }}
      onBlur={() => !cancelled.current && onSave(value)}
    />
  )
}

/** Static visual representation of a card, shared with DragOverlay. */
function CardBody({
  card,
  column,
  editing,
  readOnly,
  expanded,
  onToggleExpand,
  onToggleSubtask,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onOpenMenu,
}) {
  const label = plain(taskDate(card.text)?.text ?? card.text)
  const closed = card.children.filter(
    (child) => child.status === 'done' || child.status === 'canceled',
  ).length

  return (
    <>
      {editing ? (
        <CardEditor text={card.text} onSave={onSaveEdit} onCancel={onCancelEdit} />
      ) : (
        <button
          type="button"
          className="board-card-text"
          data-empty={!label || undefined}
          disabled={readOnly}
          aria-label={t('board.editCard', { text: label || t('board.untitled') })}
          onClick={onStartEdit}
        >
          {label || t('board.untitled')}
          <TaskDateBadge text={card.text} />
        </button>
      )}
      {card.children.length > 0 && (
        <div className="board-card-sub-wrap">
          <button
            type="button"
            className="board-card-sub"
            data-complete={closed === card.children.length || undefined}
            aria-expanded={expanded}
            title={card.children.map((child) => plain(child.text)).join('\n')}
            onClick={(event) => {
              event.stopPropagation()
              onToggleExpand?.()
            }}
          >
            <ListChecks size={13} aria-hidden="true" />
            <span>
              {t('board.subtasks', {
                done: closed,
                total: card.children.length,
              })}
            </span>
            {expanded ? (
              <ChevronDown size={12} aria-hidden="true" />
            ) : (
              <ChevronRight size={12} aria-hidden="true" />
            )}
          </button>
          {expanded && (
            <ul className="board-subtasks">
              {card.children.map((child) => {
                const isDone = child.status === 'done' || child.status === 'canceled'
                return (
                  <li key={child.mark} className="board-subtask" data-done={isDone || undefined}>
                    <label>
                      <input
                        type="checkbox"
                        checked={isDone}
                        disabled={readOnly}
                        onChange={(event) => {
                          event.stopPropagation()
                          onToggleSubtask?.(child.mark, event.target.checked ? 'done' : 'todo')
                        }}
                      />
                      <span>{plain(child.text)}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      {!editing && onOpenMenu && (
        <button
          type="button"
          className="board-card-menu"
          aria-label={t('board.cardActions', { text: label || t('board.untitled') })}
          aria-haspopup="menu"
          onClick={(event) => {
            event.stopPropagation()
            const box = event.currentTarget.getBoundingClientRect()
            onOpenMenu(card, column, box.left, box.bottom, event.currentTarget)
          }}
          onContextMenu={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onOpenMenu(card, column, event.clientX, event.clientY, event.currentTarget)
          }}
        >
          <Ellipsis size={16} aria-hidden="true" />
        </button>
      )}
    </>
  )
}

function SortableCard({
  card,
  column,
  columns,
  current,
  compact,
  readOnly,
  editing,
  expanded,
  onToggleExpand,
  onToggleSubtask,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onOpenMenu,
  onSwipeMove,
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: cardId(card.mark),
    disabled: compact || readOnly || editing,
  })
  const sortableAttrs = { ...attributes }
  delete sortableAttrs.role
  delete sortableAttrs['aria-disabled']
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className="board-card"
      data-status={card.status}
      data-dragged={isDragging || undefined}
      {...sortableAttrs}
      {...listeners}
      onTouchStart={(event) => {
        if (!compact || readOnly || editing) return
        if (event.touches.length !== 1) return
        const touch = event.touches[0]
        event.currentTarget.dataset.cardX = String(touch.clientX)
        event.currentTarget.dataset.cardY = String(touch.clientY)
      }}
      onTouchEnd={(event) => {
        if (!compact || readOnly || editing) return
        if (event.changedTouches.length !== 1) return
        const sx = Number(event.currentTarget.dataset.cardX)
        const sy = Number(event.currentTarget.dataset.cardY)
        delete event.currentTarget.dataset.cardX
        delete event.currentTarget.dataset.cardY
        if (!Number.isFinite(sx) || !Number.isFinite(sy)) return
        const touch = event.changedTouches[0]
        const delta = classifyBoardCardSwipe({
          startX: sx,
          startY: sy,
          endX: touch.clientX,
          endY: touch.clientY,
          viewportWidth: window.innerWidth,
        })
        const next = adjacentColumnIndex(columns.length, current, delta)
        if (next >= 0) {
          triggerHaptic('threshold')
          onSwipeMove(card.mark, columns[next], next)
        }
      }}
    >
      <CardBody
        card={card}
        column={column}
        editing={editing}
        readOnly={readOnly}
        expanded={expanded}
        onToggleExpand={onToggleExpand}
        onToggleSubtask={onToggleSubtask}
        onStartEdit={onStartEdit}
        onSaveEdit={onSaveEdit}
        onCancelEdit={onCancelEdit}
        onOpenMenu={onOpenMenu}
      />
    </li>
  )
}

function SortableColumn({ column, compact, readOnly, children }) {
  const canDrag = !compact && !readOnly && !column.virtual && Boolean(column.title)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({
      id: colId(column.title),
      disabled: !canDrag,
    })
  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
  }
  const handleProps = canDrag
    ? {
        ...attributes,
        ...listeners,
        'aria-label': t('board.dragColumn', { column: column.title }),
      }
    : null

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="board-column"
      data-column={column.status ?? undefined}
      data-over={isOver || undefined}
      data-dragged={isDragging || undefined}
    >
      {children(handleProps)}
    </div>
  )
}

/**
 * Any note as a Kanban board:
 * - If the note has H2 sections, each H2 section is a column.
 * - Otherwise, displays virtual columns by status (`Fazer`, `Fazendo`, `Esperando`, `Concluído`)
 *   with an optional button to materialize the H2 sections in the note.
 * Powered by `@dnd-kit` for reliable Pointer, Touch and Keyboard drag-and-drop.
 */
export function TaskBoard({ body, onChange, compact = false, readOnly = false }) {
  const [tab, setTab] = useState(0)
  const [history, setHistory] = useState([])
  const [adding, setAdding] = useState(null)
  const [quickText, setQuickText] = useState('')
  const [addingCol, setAddingCol] = useState(false)
  const [newColName, setNewColName] = useState('')
  const [renamingCol, setRenamingCol] = useState(null)
  const [renameText, setRenameText] = useState('')
  const [activeId, setActiveId] = useState(null)
  const [editing, setEditing] = useState(null)
  const [notice, setNotice] = useState('')
  const [expandedCards, setExpandedCards] = useState(() => new Set())
  const [doneCollapsed, setDoneCollapsed] = useState(false)
  const [showAllDone, setShowAllDone] = useState(false)
  const [query, setQuery] = useState('')
  const [onlyDue, setOnlyDue] = useState(false)
  const [hideDone, setHideDone] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const quickInputRef = useRef(null)
  const bodyRef = useRef(body)
  bodyRef.current = body

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const language = currentLanguage()
  const rawColumns = useMemo(() => boardColumns(body, { language }), [body, language])
  const isVirtual = rawColumns.some((column) => column.virtual)

  const columns = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rawColumns
      .filter((col) => !(hideDone && col.status === 'done'))
      .map((col) => {
        const filtered = col.cards.filter((card) => {
          if (hideDone && (card.status === 'done' || card.status === 'canceled')) return false
          if (onlyDue) {
            const due = taskDueState(card.text)
            if (due !== 'today' && due !== 'overdue') return false
          }
          if (q) {
            const hay = [card.text, ...card.children.map((c) => c.text)].join(' ').toLowerCase()
            if (!hay.includes(q)) return false
          }
          return true
        })
        return { ...col, cards: filtered }
      })
  }, [rawColumns, query, onlyDue, hideDone])

  const current = Math.min(tab, Math.max(0, columns.length - 1))
  const visible = compact ? columns.slice(current, current + 1) : columns
  const columnIds = useMemo(() => visible.map((c) => colId(c.title)), [visible])

  const activeCard = useMemo(() => {
    if (!activeId || !String(activeId).startsWith('card:')) return null
    const mark = Number(String(activeId).slice(5))
    for (const col of rawColumns) {
      const found = col.cards.find((c) => c.mark === mark)
      if (found) return { card: found, column: col }
    }
    return null
  }, [activeId, rawColumns])

  const activeColumn = useMemo(() => {
    if (!activeId || !String(activeId).startsWith('col:')) return null
    const title = String(activeId).slice(4)
    return rawColumns.find((c) => c.title === title) ?? null
  }, [activeId, rawColumns])

  function apply(next) {
    if (next === bodyRef.current) return
    setHistory((previous) => [...previous.slice(-49), bodyRef.current])
    setNotice('')
    onChange(next)
  }

  const undo = useCallback(() => {
    setHistory((previous) => {
      const last = previous.at(-1)
      if (last === undefined) return previous
      setNotice('')
      onChange(last)
      return previous.slice(0, -1)
    })
  }, [onChange])

  // Keyboard Ctrl+Z / Cmd+Z undo while viewing the Board (outside text inputs).
  useEffect(() => {
    if (readOnly) return
    const onKeyDown = (event) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.shiftKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'z'
      )
        return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return
      if (!history.length) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [history.length, readOnly, undo])

  function materialize() {
    apply(materializeBoardColumns(bodyRef.current, { language }))
  }

  function archive() {
    const { body: next, count } = archiveClosedTasks(bodyRef.current, t('tasks.archiveTitle'))
    if (!count) return setNotice(t('tasks.archiveNone'))
    apply(next)
    setNotice(t('tasks.archived', { count }))
  }

  function moveCard(mark, column, before) {
    apply(
      moveCardToColumn(bodyRef.current, mark, column.title, before, {
        virtual: column.virtual,
      }),
    )
  }

  function changeStatus(card, status) {
    const result = applyTaskStatusChange(bodyRef.current, card.mark, status, {
      moveCompleted: taskSettings.moveCompleted,
      language,
    })
    if (result.body === bodyRef.current) return
    apply(result.body)
    if (result.moved) {
      const label = result.targetSection
        ? t('task.movedToSection', { section: result.targetSection })
        : t('task.movedBack')
      toast(label, {
        action: {
          label: t('board.undo'),
          onClick: () => undo(),
        },
      })
    }
  }

  function toggleSubtask(mark, status) {
    apply(setCardStatus(bodyRef.current, mark, status))
  }

  function saveText(card, text) {
    setEditing(null)
    if (text.trim() && text.trim() !== card.text.trim())
      apply(setCardText(bodyRef.current, card.mark, text))
  }

  function submitNewColumn(event) {
    event.preventDefault()
    const clean = newColName.trim()
    if (!clean) return
    apply(addBoardColumn(bodyRef.current, clean))
    setNewColName('')
    setAddingCol(false)
  }

  function saveRenameColumn(oldTitle) {
    const clean = renameText.trim()
    setRenamingCol(null)
    if (clean && clean !== oldTitle) apply(renameBoardColumn(bodyRef.current, oldTitle, clean))
  }

  function openMenu(card, column, x, y, opener) {
    openTaskMenu({
      x,
      y,
      current: card.status,
      restoreFocus: () => opener?.focus(),
      onSelect: (status) => changeStatus(card, status),
      extra: [
        ...(readOnly ? [] : [{ label: t('board.edit'), onSelect: () => setEditing(card.mark) }]),
        ...rawColumns
          .filter((item) => item.title !== column.title)
          .map((item) => ({
            label: t('board.moveTo', { lane: item.title || t('board.noSection') }),
            onSelect: () => moveCard(card.mark, item, null),
          })),
      ],
    })
  }

  function submitQuickAdd(event, column) {
    event.preventDefault()
    const clean = quickText.trim()
    if (!clean) return
    const targetLane = column.virtual ? '' : column.title
    apply(addBoardTask(bodyRef.current, targetLane, column.status ?? 'todo', clean))
    setQuickText('')
    requestAnimationFrame(() => quickInputRef.current?.focus())
  }

  function handleDragStart(event) {
    setActiveId(String(event.active.id))
  }

  function handleDragEnd(event) {
    const { active, over } = event
    setActiveId(null)
    if (!over || active.id === over.id) return
    const fromId = String(active.id)
    const overId = String(over.id)

    if (fromId.startsWith('col:')) {
      const fromTitle = fromId.slice(4)
      let toTitle = null
      if (overId.startsWith('col:')) {
        toTitle = overId.slice(4)
      } else if (overId.startsWith('card:')) {
        const overMark = Number(overId.slice(5))
        toTitle = rawColumns.find((c) => c.cards.some((card) => card.mark === overMark))?.title
      }
      if (toTitle && toTitle !== fromTitle) {
        apply(reorderBoardColumns(bodyRef.current, fromTitle, toTitle))
      }
      return
    }

    if (!fromId.startsWith('card:')) return
    const mark = Number(fromId.slice(5))

    if (overId.startsWith('col:')) {
      const title = overId.slice(4)
      const targetCol = rawColumns.find((c) => c.title === title)
      if (targetCol) moveCard(mark, targetCol, null)
      return
    }

    if (overId.startsWith('card:')) {
      const overMark = Number(overId.slice(5))
      const sourceCol = rawColumns.find((c) => c.cards.some((card) => card.mark === mark))
      const targetCol = rawColumns.find((c) => c.cards.some((card) => card.mark === overMark))
      if (!targetCol) return
      const overIndex = targetCol.cards.findIndex((card) => card.mark === overMark)
      const sourceIndex =
        sourceCol === targetCol ? targetCol.cards.findIndex((card) => card.mark === mark) : -1
      const before =
        sourceCol === targetCol && sourceIndex < overIndex
          ? (targetCol.cards[overIndex + 1]?.mark ?? null)
          : overMark
      moveCard(mark, targetCol, before)
    }
  }

  return (
    <section
      className="task-board"
      data-compact={compact || undefined}
      data-dragging={activeId !== null ? '' : undefined}
      aria-label={t('board.label')}
    >
      <div className="board-toolbar">
        <div className="board-toolbar-main">
          <label className="board-filter-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder={t('board.filterPlaceholder')}
              aria-label={t('board.filterPlaceholder')}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {compact && (
            <button
              type="button"
              className="board-filter-toggle"
              aria-label={t('board.filterDue')}
              aria-expanded={filtersOpen || onlyDue || hideDone}
              aria-pressed={onlyDue || hideDone}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
            </button>
          )}
          <div className="board-actions">
            {!readOnly && isVirtual && (
              <button
                type="button"
                className="board-undo"
                aria-label={t('board.materialize')}
                title={t('board.materialize')}
                onClick={materialize}
              >
                <Columns3 size={15} aria-hidden="true" />
                {!compact && t('board.materialize')}
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                className="board-undo"
                aria-label={t('board.archive')}
                title={t('board.archive')}
                onClick={archive}
              >
                <Archive size={15} aria-hidden="true" />
                {!compact && t('board.archive')}
              </button>
            )}
            <button
              type="button"
              className="board-undo"
              aria-label={t('board.undo')}
              title={t('board.undo')}
              disabled={!history.length}
              onClick={undo}
            >
              <Undo2 size={15} aria-hidden="true" />
              {!compact && t('board.undo')}
            </button>
          </div>
        </div>
        {(!compact || filtersOpen || onlyDue || hideDone) && (
          <div className="board-filters">
            <button
              type="button"
              className="board-filter-chip"
              aria-pressed={onlyDue}
              onClick={() => setOnlyDue((v) => !v)}
            >
              <CalendarClock size={13} aria-hidden="true" />
              {t('board.filterDue')}
            </button>
            <button
              type="button"
              className="board-filter-chip"
              aria-pressed={hideDone}
              onClick={() => setHideDone((v) => !v)}
            >
              <EyeOff size={13} aria-hidden="true" />
              {t('board.filterHideDone')}
            </button>
          </div>
        )}
      </div>

      {isVirtual && <p className="board-virtual-hint">{t('board.virtualHint')}</p>}

      {notice && (
        <p className="board-notice" role="status">
          {notice}
        </p>
      )}

      {compact && (
        <div className="board-tabs" role="tablist" aria-label={t('board.columns')}>
          {columns.map((column, index) => (
            <button
              key={`${index}:${column.title}`}
              type="button"
              role="tab"
              aria-selected={current === index}
              data-column={column.status ?? undefined}
              onClick={() => setTab(index)}
            >
              {column.title || t('board.noSection')}
              <span className="count">{column.cards.length}</span>
            </button>
          ))}
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={(args) => {
          const draggingColumn = String(args.active.id).startsWith('col:')
          const hits = pointerWithin(args)
          if (hits.length) {
            if (draggingColumn) {
              const colHit = hits.find((h) => String(h.id).startsWith('col:'))
              return colHit ? [colHit] : hits
            }
            const cardHit = hits.find((h) => String(h.id).startsWith('card:'))
            return cardHit ? [cardHit] : hits
          }
          return closestCorners(args)
        }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div
          className="board-columns"
          onTouchStart={(event) => {
            if (!compact || event.touches.length !== 1) return
            if (event.target.closest('.board-card')) return
            const touch = event.touches[0]
            event.currentTarget.dataset.swipeX = String(touch.clientX)
            event.currentTarget.dataset.swipeY = String(touch.clientY)
          }}
          onTouchEnd={(event) => {
            if (!compact || event.changedTouches.length !== 1) return
            const sx = Number(event.currentTarget.dataset.swipeX)
            const sy = Number(event.currentTarget.dataset.swipeY)
            delete event.currentTarget.dataset.swipeX
            delete event.currentTarget.dataset.swipeY
            if (!Number.isFinite(sx) || !Number.isFinite(sy)) return
            const touch = event.changedTouches[0]
            const delta = classifyBoardColumnSwipe({
              startX: sx,
              startY: sy,
              endX: touch.clientX,
              endY: touch.clientY,
              viewportWidth: window.innerWidth,
            })
            const next = adjacentColumnIndex(columns.length, current, delta)
            if (next >= 0) {
              triggerHaptic('heading')
              setTab(next)
            }
          }}
        >
          <SortableContext items={columnIds} strategy={horizontalListSortingStrategy}>
            {visible.map((column) => {
              const isDoneCol = column.status === 'done'
              const isCollapsed = isDoneCol && doneCollapsed && !compact
              const limitedCards =
                isDoneCol && !showAllDone && column.cards.length > DONE_PREVIEW_LIMIT
                  ? column.cards.slice(-DONE_PREVIEW_LIMIT)
                  : column.cards
              const name = column.title || t('board.noSection')
              const itemIds = limitedCards.map((c) => cardId(c.mark))

              return (
                <SortableColumn
                  key={`${column.heading}:${column.title}`}
                  column={column}
                  compact={compact}
                  readOnly={readOnly}
                >
                  {(handleProps) => (
                    <>
                      {!compact ? (
                        <header className="board-column-header">
                          {handleProps && (
                            <button type="button" className="board-col-handle" {...handleProps}>
                              <GripVertical size={13} aria-hidden="true" />
                            </button>
                          )}
                          {isDoneCol && (
                            <button
                              type="button"
                              className="board-collapse-btn"
                              aria-label={
                                isCollapsed ? t('board.expandDone') : t('board.collapseDone')
                              }
                              onClick={() => setDoneCollapsed((v) => !v)}
                            >
                              {isCollapsed ? (
                                <ChevronRight size={14} aria-hidden="true" />
                              ) : (
                                <ChevronDown size={14} aria-hidden="true" />
                              )}
                            </button>
                          )}
                          {renamingCol === column.title ? (
                            <input
                              className="board-col-rename"
                              autoFocus
                              value={renameText}
                              aria-label={t('board.renameColumn')}
                              onChange={(event) => setRenameText(event.target.value)}
                              onBlur={() => saveRenameColumn(column.title)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault()
                                  saveRenameColumn(column.title)
                                } else if (event.key === 'Escape') {
                                  event.preventDefault()
                                  setRenamingCol(null)
                                }
                              }}
                            />
                          ) : (
                            <span
                              className="board-column-title"
                              onDoubleClick={() => {
                                if (readOnly || column.virtual || !column.title) return
                                setRenamingCol(column.title)
                                setRenameText(column.title)
                              }}
                            >
                              {name}
                            </span>
                          )}
                          <span className="count">{column.cards.length}</span>
                          {!readOnly && (
                            <button
                              type="button"
                              className="board-add"
                              aria-label={t('board.addIn', { column: name })}
                              title={t('board.add')}
                              onClick={() => {
                                setAdding(column.title)
                                setQuickText('')
                                requestAnimationFrame(() => quickInputRef.current?.focus())
                              }}
                            >
                              <Plus size={14} aria-hidden="true" />
                            </button>
                          )}
                        </header>
                      ) : (
                        !readOnly &&
                        adding !== column.title && (
                          <button
                            type="button"
                            className="board-compact-add"
                            aria-label={t('board.addIn', { column: name })}
                            onClick={() => {
                              setAdding(column.title)
                              setQuickText('')
                              requestAnimationFrame(() => quickInputRef.current?.focus())
                            }}
                          >
                            <Plus size={16} aria-hidden="true" />
                            <span>{t('board.newTask')}</span>
                          </button>
                        )
                      )}

                      {!isCollapsed && (
                        <>
                          {adding === column.title && (
                            <form
                              className="board-add-form"
                              onSubmit={(event) => submitQuickAdd(event, column)}
                            >
                              <input
                                ref={quickInputRef}
                                name="task"
                                autoFocus
                                value={quickText}
                                onChange={(event) => setQuickText(event.target.value)}
                                aria-label={t('board.newTask')}
                                placeholder={t('board.quickAddPlaceholder')}
                                onKeyDown={(event) => {
                                  if (event.key === 'Escape') {
                                    setAdding(null)
                                    setQuickText('')
                                  }
                                }}
                              />
                              <button type="submit">{t('board.save')}</button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdding(null)
                                  setQuickText('')
                                }}
                              >
                                {t('board.cancel')}
                              </button>
                            </form>
                          )}

                          <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
                            <ul className="board-cards">
                              {limitedCards.map((card) => (
                                <SortableCard
                                  key={card.mark}
                                  card={card}
                                  column={column}
                                  columns={columns}
                                  current={current}
                                  compact={compact}
                                  readOnly={readOnly}
                                  editing={editing === card.mark}
                                  expanded={expandedCards.has(card.mark)}
                                  onToggleExpand={() =>
                                    setExpandedCards((prev) => {
                                      const next = new Set(prev)
                                      if (next.has(card.mark)) next.delete(card.mark)
                                      else next.add(card.mark)
                                      return next
                                    })
                                  }
                                  onToggleSubtask={toggleSubtask}
                                  onStartEdit={() => setEditing(card.mark)}
                                  onSaveEdit={(text) => saveText(card, text)}
                                  onCancelEdit={() => setEditing(null)}
                                  onOpenMenu={openMenu}
                                  onSwipeMove={(mark, targetCol, nextIndex) => {
                                    moveCard(mark, targetCol, null)
                                    setTab(nextIndex)
                                  }}
                                />
                              ))}
                            </ul>
                          </SortableContext>

                          {isDoneCol &&
                            !showAllDone &&
                            column.cards.length > DONE_PREVIEW_LIMIT && (
                              <button
                                type="button"
                                className="board-show-all"
                                onClick={() => setShowAllDone(true)}
                              >
                                {t('board.showAllDone', { count: column.cards.length })}
                              </button>
                            )}

                          {!column.cards.length && adding !== column.title && (
                            <p className="board-none">{t('board.noCards')}</p>
                          )}
                        </>
                      )}
                    </>
                  )}
                </SortableColumn>
              )
            })}
          </SortableContext>

          {!compact && !readOnly && !isVirtual && (
            <div className="board-new-column">
              {addingCol ? (
                <form className="board-add-form" onSubmit={submitNewColumn}>
                  <input
                    autoFocus
                    value={newColName}
                    onChange={(event) => setNewColName(event.target.value)}
                    aria-label={t('board.addColumn')}
                    placeholder={t('board.addColumnPlaceholder')}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        setAddingCol(false)
                        setNewColName('')
                      }
                    }}
                  />
                  <button type="submit">{t('board.save')}</button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingCol(false)
                      setNewColName('')
                    }}
                  >
                    {t('board.cancel')}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  className="board-add-col-btn"
                  onClick={() => setAddingCol(true)}
                >
                  <Plus size={14} aria-hidden="true" />
                  {t('board.addColumn')}
                </button>
              )}
            </div>
          )}
        </div>

        <DragOverlay>
          {activeCard ? (
            <div className="board-card board-card-overlay" data-status={activeCard.card.status}>
              <CardBody
                card={activeCard.card}
                column={activeCard.column}
                editing={false}
                readOnly
                expanded={false}
              />
            </div>
          ) : activeColumn ? (
            <div className="board-column board-column-overlay">
              <header className="board-column-header">
                <span className="board-column-title">{activeColumn.title}</span>
                <span className="count">{activeColumn.cards.length}</span>
              </header>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </section>
  )
}
