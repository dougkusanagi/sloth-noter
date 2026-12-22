import { createPortal } from 'react-dom'
import { inlineSyntax } from '../live-markdown.js'
import { resolveImage, importImage, markdownImage } from '../images.js'
import { clipboardImageFiles } from '../clipboard.js'
import { desktopInvoke } from '../persistence-desktop.js'
import { openExternalLink } from '../external-links.js'
import { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Archive,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Columns3,
  Ellipsis,
  EyeOff,
  GripVertical,
  Image,
  ListChecks,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Undo2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { addBoardTask, matchesTaskFilter, setCardStatus } from '../task-board.js'
import {
  addBoardColumn,
  applyTaskStatusChange,
  boardColumns,
  materializeBoardColumns,
  moveCardToColumn,
  renameBoardColumn,
  reorderBoardColumns,
  saveCard,
} from '../task-note.js'
import { archiveClosedTasks } from '../task-archive.js'
import { openTaskMenu, taskMenuProps } from '../editor/task-menu.js'
import { taskIcons } from '../editor/task-icons.js'
import { DATE_KINDS } from '../editor/task-date-picker.js'
import { plain } from './tasks-library.jsx'
import { TaskDateBadge } from './task-date-badge.jsx'
import { setTaskDate, stripTaskDates, taskDates, taskDayText, withTaskDate } from '../task-dates.js'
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

const WikiContext = createContext(null)

function Cover({ image }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let live = true
    resolveImage(image.src)
      .then((value) => {
        if (live) setUrl(value)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [image.src])
  return url ? (
    <img
      className="board-cover"
      draggable={false}
      alt={image.alt}
      src={url}
      onError={() => setUrl(null)}
    />
  ) : null
}

function CardContent({ text }) {
  const openWiki = useContext(WikiContext)
  const tokens = useMemo(() => inlineSyntax(text), [text])
  const image = tokens.find((token) => token.kind === 'image')
  const parts = []
  let offset = 0
  for (const token of tokens) {
    if (token.start < offset || !['image', 'link', 'wiki'].includes(token.kind)) continue
    parts.push(plain(text.slice(offset, token.start)))
    offset = token.end
    if (token.kind === 'image') continue
    const caption = plain(text.slice(token.contentStart, token.contentEnd))
    const wiki = token.kind === 'wiki'
    if (!wiki && !/^(https?:\/\/|mailto:)/i.test(token.href)) {
      parts.push(caption)
      continue
    }
    parts.push(
      <a
        key={token.start}
        draggable={false}
        href={wiki ? '#' : token.href}
        onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (wiki) openWiki?.(token.target)
          else openExternalLink(token.href)
        }}
      >
        {caption}
      </a>,
    )
  }
  parts.push(plain(text.slice(offset)))
  return (
    <>
      {image && <Cover key={image.src} image={image} />}
      {parts.some((part) => typeof part !== 'string' || part.trim())
        ? parts
        : image?.alt || t('board.untitled')}
    </>
  )
}

/** Static visual representation of a card, shared with DragOverlay. */
function CardBody({
  card,
  column,
  readOnly,
  expanded,
  onToggleExpand,
  onToggleSubtask,
  onStartEdit,
  onOpenMenu,
}) {
  const text = stripTaskDates(card.text)
  const { clean: textWithoutTags, tags } = extractCardTags(text)
  const label = plain(textWithoutTags)
  const closed = card.children.filter(
    (child) => child.status === 'done' || child.status === 'canceled',
  ).length

  return (
    <>
      <div className="board-card-text" data-empty={!label || undefined}>
        {!readOnly && (
          <button
            type="button"
            className="board-edit-hit"
            aria-label={t('board.editCard', { text: label || t('board.untitled') })}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={onStartEdit}
          />
        )}
        <CardContent text={textWithoutTags} />
        <TaskDateBadge
          text={card.text}
          closed={card.status === 'done' || card.status === 'canceled'}
          onEdit={
            onOpenMenu && !readOnly
              ? (kind, element) => {
                  const box = element.getBoundingClientRect()
                  onOpenMenu(card, column, box.left, box.bottom + 4, element, kind)
                }
              : undefined
          }
        />
        {tags.length > 0 && (
          <span className="board-card-tags">
            {tags.map((tag) => (
              <span key={tag} className="board-card-tag">
                {tag}
              </span>
            ))}
          </span>
        )}
      </div>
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
      {onOpenMenu && (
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
  expanded,
  onToggleExpand,
  onToggleSubtask,
  onStartEdit,
  onOpenMenu,
  insertBefore,
  onSwipeMove,
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: cardId(card.mark),
    disabled: compact || readOnly,
  })
  const menuProps = taskMenuProps(
    readOnly ? undefined : (x, y, element) => onOpenMenu(card, column, x, y, element),
  )
  // Outside the compact board a long press starts dragging, so only the right click opens it.
  const pressProps = compact ? menuProps : { onContextMenu: menuProps.onContextMenu }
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
      data-insert={insertBefore || undefined}
      data-status={card.status}
      data-dragged={isDragging || undefined}
      {...sortableAttrs}
      {...listeners}
      {...pressProps}
      onTouchStart={(event) => {
        if (!compact || readOnly) return
        if (event.touches.length !== 1) return
        const touch = event.touches[0]
        event.currentTarget.dataset.cardX = String(touch.clientX)
        event.currentTarget.dataset.cardY = String(touch.clientY)
      }}
      onTouchEnd={(event) => {
        if (!compact || readOnly) return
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
        readOnly={readOnly}
        expanded={expanded}
        onToggleExpand={onToggleExpand}
        onToggleSubtask={onToggleSubtask}
        onStartEdit={onStartEdit}
        onOpenMenu={onOpenMenu}
      />
    </li>
  )
}

function SortableColumn({ targeted, column, compact, readOnly, children }) {
  const canDrag = !compact && !readOnly && !column.virtual && Boolean(column.title)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({
      id: colId(column.title),
      disabled: { draggable: !canDrag, droppable: compact || readOnly },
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
      data-over={targeted || isOver || undefined}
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
const CARD_TAG_RE = /(?:^|\s)(#[\p{L}\p{N}_-]+)/gu
const SUGGESTED_TAGS = ['#prioridade', '#segurança', '#urgente', '#bug', '#ideia']

function normalizeTag(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '-')
  return cleaned ? `#${cleaned}` : ''
}

function extractCardTags(text) {
  const tags = []
  const seen = new Set()
  const clean = text
    .replace(CARD_TAG_RE, (_, tag) => {
      const key = tag.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        tags.push(tag)
      }
      return ''
    })
    .replace(/\s{2,}/g, ' ')
    .trim()
  return { clean, tags }
}

function joinCardTags(text, tags) {
  const base = text.trim()
  const tail = tags.join(' ')
  return [base, tail].filter(Boolean).join(' ')
}

/** Edits one card. Nothing reaches the note until "Salvar", so cancelling discards everything. */
function CardDetailModal({ card, onSave, onClose }) {
  // The dates have their own buttons, so their codes stay out of the text field.
  const initial = useMemo(() => {
    const dates = {}
    for (const { kind, value } of taskDates(card.text))
      if (DATE_KINDS.includes(kind)) dates[kind] ??= value
    const text = DATE_KINDS.reduce((value, kind) => withTaskDate(value, kind, null), card.text)
    return { ...extractCardTags(text), dates }
  }, [card.text])
  const dialog = useRef(null)
  const field = useRef(null)
  const [text, setText] = useState(initial.clean)
  const [tags, setTags] = useState(initial.tags)
  const [dates, setDates] = useState(initial.dates)
  const [tagInput, setTagInput] = useState('')
  const [status, setStatus] = useState(card.status)
  const [children, setChildren] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const statuses = ['todo', 'doing', 'waiting', 'done', 'canceled']
  const textChanged =
    text.trim() !== initial.clean ||
    tags.join(' ') !== initial.tags.join(' ') ||
    DATE_KINDS.some((kind) => dates[kind] !== initial.dates[kind])
  const changed =
    textChanged ||
    Boolean(tagInput.trim()) ||
    status !== card.status ||
    Object.keys(children).length > 0

  useEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element.showModal()
    field.current.focus()
    field.current.setSelectionRange(field.current.value.length, field.current.value.length)
    return () => {
      element.close()
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  async function pasteImage(event) {
    const files = clipboardImageFiles(event.clipboardData)
    if (!files.length) return
    event.preventDefault()
    event.stopPropagation()
    if (busy) return
    const input = event.currentTarget
    const at = input.selectionEnd
    setBusy(true)
    setError('')
    try {
      const invoke = await desktopInvoke()
      const images = await Promise.all(
        files.map(async (file) => markdownImage(file.name, await importImage(file, invoke))),
      )
      if (!input.isConnected) return
      const insert = ` ${images.join(' ')} `
      setText((value) => value.slice(0, at) + insert + value.slice(at))
      requestAnimationFrame(() => input.setSelectionRange(at + insert.length, at + insert.length))
    } catch {
      setError(t('images.invalid'))
    } finally {
      setBusy(false)
    }
  }

  function addTag(raw) {
    const normalized = normalizeTag(raw)
    if (!normalized) return
    setTags((prev) =>
      prev.some((item) => item.toLowerCase() === normalized.toLowerCase())
        ? prev
        : [...prev, normalized],
    )
    setTagInput('')
  }

  function removeTag(tag) {
    setTags((prev) => prev.filter((item) => item !== tag))
  }

  function handleSave(event) {
    event?.preventDefault()
    if (busy) return
    if (!text.trim() && !tags.length) return setError(t('board.textRequired'))
    // A tag typed but not yet added still counts.
    const pending = normalizeTag(tagInput)
    const allTags = pending && !tags.includes(pending) ? [...tags, pending] : tags
    const saved = onSave({
      text:
        textChanged || pending
          ? DATE_KINDS.reduce(
              (value, kind) => (dates[kind] ? withTaskDate(value, kind, dates[kind]) : value),
              joinCardTags(text, allTags),
            )
          : card.text,
      status,
      children,
    })
    if (!saved) setError(t('board.cardChanged'))
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="board-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('board.modalTitle')}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A click outside only closes the card while there is nothing to lose.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !changed) onClose()
      }}
    >
      <header className="board-modal-header">
        <h3>{t('board.modalTitle')}</h3>
        <button
          type="button"
          className="button quiet board-modal-close"
          aria-label={t('board.cancel')}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <form className="board-modal-body" onSubmit={handleSave}>
        <label className="board-modal-field">
          <span>{t('board.modalText')}</span>
          <textarea
            className="board-modal-textarea"
            ref={field}
            rows={3}
            readOnly={busy}
            onPaste={pasteImage}
            value={text}
            onChange={(event) => setText(event.target.value.replace(/\n/g, ' '))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSave(event)
            }}
          />
        </label>

        <div className="board-modal-section">
          <span className="board-modal-label">
            <Tag size={13} aria-hidden="true" />
            {t('board.modalTags')}
          </span>
          {tags.length > 0 && (
            <div className="board-modal-tags">
              {tags.map((tag) => (
                <span key={tag} className="board-card-tag board-card-tag-editable">
                  {tag}
                  <button
                    type="button"
                    aria-label={t('board.removeTag', { tag })}
                    onClick={() => removeTag(tag)}
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="board-modal-tag-row">
            <input
              type="text"
              className="board-modal-tag-input"
              value={tagInput}
              placeholder={t('board.modalTagPlaceholder')}
              onChange={(event) => setTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addTag(tagInput)
                }
              }}
            />
            <button type="button" className="button quiet" onClick={() => addTag(tagInput)}>
              {t('board.modalAddTag')}
            </button>
          </div>
          <div className="board-modal-suggestions">
            {SUGGESTED_TAGS.filter(
              (item) => !tags.some((existing) => existing.toLowerCase() === item.toLowerCase()),
            ).map((item) => (
              <button
                key={item}
                type="button"
                className="board-tag-suggestion"
                onClick={() => addTag(item)}
              >
                + {item}
              </button>
            ))}
          </div>
        </div>

        <div className="board-modal-section">
          <span className="board-modal-label">
            <CalendarDays size={13} aria-hidden="true" />
            {t('task.dates')}
          </span>
          <div className="board-modal-dates">
            {DATE_KINDS.map((kind) => {
              const value = dates[kind]
              return (
                <button
                  key={kind}
                  type="button"
                  className="board-date-button"
                  aria-haspopup="dialog"
                  data-date-kind={kind}
                  data-set={value ? '' : undefined}
                  title={t(`task.dateHint.${kind}`)}
                  onClick={(event) => {
                    const opener = event.currentTarget
                    const box = opener.getBoundingClientRect()
                    openTaskMenu({
                      x: box.left,
                      y: box.bottom + 4,
                      dateKind: kind,
                      dates: {
                        text: DATE_KINDS.reduce(
                          (line, item) =>
                            dates[item] ? withTaskDate(line, item, dates[item]) : line,
                          '',
                        ),
                        onChange: (_, next) =>
                          setDates((previous) => ({ ...previous, [kind]: next ?? undefined })),
                      },
                      restoreFocus: () => opener.focus(),
                    })
                  }}
                >
                  <span
                    className="task-menu-icon"
                    aria-hidden="true"
                    dangerouslySetInnerHTML={{ __html: taskIcons[kind] }}
                  />
                  <span>
                    <small>{t(`task.dateKind.${kind}`)}</small>
                    {value ? taskDayText(value) : t('task.dateSet')}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="board-modal-section">
          <span className="board-modal-label">{t('board.modalStatus')}</span>
          <div className="board-modal-statuses">
            {statuses.map((item) => (
              <button
                key={item}
                type="button"
                className="board-filter-chip"
                aria-pressed={status === item}
                onClick={() => setStatus(item)}
              >
                {t(`task.status.${item}`)}
              </button>
            ))}
          </div>
        </div>

        {card.children.length > 0 && (
          <div className="board-modal-section">
            <span className="board-modal-label">{t('board.modalSubtasks')}</span>
            <ul className="board-subtasks">
              {card.children.map((child) => {
                const current = children[child.mark] ?? child.status
                const isDone = current === 'done' || current === 'canceled'
                return (
                  <li key={child.mark} className="board-subtask" data-done={isDone || undefined}>
                    <label>
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={(event) => {
                          const next = event.target.checked ? 'done' : 'todo'
                          setChildren((previous) => ({ ...previous, [child.mark]: next }))
                        }}
                      />
                      <span>{plain(child.text)}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {error && (
          <p className="board-modal-error" role="alert">
            {error}
          </p>
        )}
        <footer className="board-modal-footer">
          <button type="button" className="button quiet" onClick={onClose}>
            {t('board.cancel')}
          </button>
          <button type="submit" className="button primary">
            {t('board.saveCard')}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body,
  )
}

export function TaskBoard({
  body,
  onChange,
  onOpenWiki,
  onOpenCover,
  compact = false,
  readOnly = false,
}) {
  const [tab, setTab] = useState(0)
  const [history, setHistory] = useState([])
  const [adding, setAdding] = useState(null)
  const [quickText, setQuickText] = useState('')
  const [addingCol, setAddingCol] = useState(false)
  const [newColName, setNewColName] = useState('')
  const [renamingCol, setRenamingCol] = useState(null)
  const [renameText, setRenameText] = useState('')
  const [slot, setSlot] = useState(null)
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
  const isVirtual = rawColumns.every((column) => column.virtual)

  const columns = useMemo(() => {
    return rawColumns
      .filter((col) => !(hideDone && col.status === 'done'))
      .map((col) => {
        const filtered = col.cards.filter((card) =>
          matchesTaskFilter(card, { query, onlyDue, hideDone }),
        )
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
    const snapshot = bodyRef.current
    setHistory((previous) => [...previous.slice(-49), snapshot])
    setNotice('')
    onChange(next)
  }

  const undo = useCallback(() => {
    const last = history.at(-1)
    if (last === undefined) return
    setNotice('')
    setHistory((previous) => previous.slice(0, -1))
    onChange(last)
  }, [history, onChange])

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
    applyStatusResult(
      applyTaskStatusChange(bodyRef.current, card.mark, status, {
        moveCompleted: taskSettings.moveCompleted,
        language,
      }),
    )
  }

  function applyStatusResult(result) {
    if (result.body === bodyRef.current) return
    const original = bodyRef.current
    apply(result.body)
    if (result.moved) {
      const label = result.targetSection
        ? t('task.movedToSection', { section: result.targetSection })
        : t('task.movedBack')
      toast(label, {
        action: {
          label: t('board.undo'),
          onClick: () => {
            if (bodyRef.current === result.body) {
              setHistory((previous) => previous.slice(0, -1))
              onChange(original)
            }
          },
        },
      })
    }
  }

  function toggleSubtask(mark, status) {
    apply(setCardStatus(bodyRef.current, mark, status))
  }

  function saveEdit(changes) {
    const result = saveCard(bodyRef.current, editing, changes, {
      moveCompleted: taskSettings.moveCompleted,
      language,
    })
    if (!result) return false
    applyStatusResult(result)
    setEditing(null)
    return true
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

  function openMenu(card, column, x, y, opener, dateKind) {
    openTaskMenu({
      x,
      y,
      dateKind,
      dates: readOnly
        ? undefined
        : {
            text: card.text,
            onChange: (kind, iso) => apply(setTaskDate(bodyRef.current, card.mark, kind, iso)),
          },
      current: card.status,
      restoreFocus: () => opener?.focus(),
      onSelect: (status) => changeStatus(card, status),
      extra: [
        ...(readOnly
          ? []
          : [{ icon: 'edit', label: t('board.edit'), onSelect: () => setEditing(card) }]),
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
    const loose = column.virtual && column.status === 'todo'
    const base =
      column.virtual && !loose ? addBoardColumn(bodyRef.current, column.title) : bodyRef.current
    apply(addBoardTask(base, loose ? '' : column.title, column.status ?? 'todo', clean))
    setQuickText('')
    requestAnimationFrame(() => quickInputRef.current?.focus())
  }

  function destination(event) {
    const { active, over, collisions } = event
    if (!over || active.id === over.id || !String(active.id).startsWith('card:')) return null
    const id = String(over.id)
    if (id.startsWith('col:')) return { title: id.slice(4), before: null }
    const mark = Number(id.slice(5))
    const column = columns.find((c) => c.cards.some((card) => card.mark === mark))
    if (!column) return null
    const index = column.cards.findIndex((card) => card.mark === mark)
    const after =
      collisions?.[0]?.data?.after ??
      (column.cards.findIndex((card) => cardId(card.mark) === active.id) < index &&
        column.cards.some((card) => cardId(card.mark) === active.id))
    return { title: column.title, before: after ? (column.cards[index + 1]?.mark ?? null) : mark }
  }

  function updateSlot(event) {
    const next = destination(event)
    setSlot((previous) =>
      previous?.title === next?.title && previous?.before === next?.before ? previous : next,
    )
  }

  function handleDragStart(event) {
    setSlot(null)
    setActiveId(String(event.active.id))
  }

  function handleDragEnd(event) {
    const { active, over } = event
    setSlot(null)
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

    const target = destination(event)
    if (!target) return
    const column = rawColumns.find((c) => c.title === target.title)
    if (column) moveCard(Number(fromId.slice(5)), column, target.before)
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
            {!readOnly && onOpenCover && (
              <button
                type="button"
                className="board-undo"
                aria-label={t('board.cover')}
                title={t('board.cover')}
                onClick={onOpenCover}
              >
                <Image size={15} aria-hidden="true" />
                {!compact && t('board.cover')}
              </button>
            )}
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
        autoScroll={{ threshold: { x: 0.06, y: 0.1 } }}
        collisionDetection={(args) => {
          const draggingColumn = String(args.active.id).startsWith('col:')
          const hits = pointerWithin(args)
          if (hits.length) {
            if (draggingColumn) {
              const colHit = hits.find((h) => String(h.id).startsWith('col:'))
              return colHit ? [colHit] : hits
            }
            const cardHit = hits.find((h) => String(h.id).startsWith('card:'))
            if (cardHit) {
              const rect = args.droppableRects.get(cardHit.id)
              return [
                {
                  ...cardHit,
                  data: {
                    ...cardHit.data,
                    after: args.pointerCoordinates.y > rect.top + rect.height / 2,
                  },
                },
              ]
            }
            const col = hits.find((h) => String(h.id).startsWith('col:'))
            if (col) {
              const column = columns.find((c) => colId(c.title) === col.id)
              const next = column?.cards.find((card) => {
                const rect = args.droppableRects.get(cardId(card.mark))
                return rect && args.pointerCoordinates.y < rect.top
              })
              if (next) return [{ id: cardId(next.mark), data: { after: false } }]
            }
            return hits
          }
          return args.pointerCoordinates ? [] : closestCorners(args)
        }}
        onDragStart={handleDragStart}
        onDragMove={updateSlot}
        onDragOver={updateSlot}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setActiveId(null)
          setSlot(null)
        }}
      >
        <WikiContext.Provider value={onOpenWiki}>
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
                    targeted={slot?.title === column.title}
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

                            <SortableContext items={itemIds} strategy={() => null}>
                              <ul
                                className="board-cards"
                                data-append={
                                  (slot?.title === column.title && slot.before === null) ||
                                  undefined
                                }
                              >
                                {limitedCards.map((card) => (
                                  <SortableCard
                                    insertBefore={slot?.before === card.mark}
                                    key={card.mark}
                                    card={card}
                                    column={column}
                                    columns={columns}
                                    current={current}
                                    compact={compact}
                                    readOnly={readOnly}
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
                                    onStartEdit={() => setEditing(card)}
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

            {!compact && !readOnly && (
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

          {createPortal(
            <DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
              {activeCard ? (
                <div className="board-card board-card-overlay" data-status={activeCard.card.status}>
                  <CardBody
                    card={activeCard.card}
                    column={activeCard.column}
                    readOnly
                    expanded={expandedCards.has(activeCard.card.mark)}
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
            </DragOverlay>,
            document.body,
          )}
        </WikiContext.Provider>
      </DndContext>
      {editing && (
        <CardDetailModal card={editing} onSave={saveEdit} onClose={() => setEditing(null)} />
      )}
    </section>
  )
}
