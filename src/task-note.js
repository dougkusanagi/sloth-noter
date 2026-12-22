import { propertyMap } from './frontmatter.js'
import {
  BOARD_COLUMNS,
  columnOf,
  dropCard,
  moveCardToLane,
  moveTasksToLane,
  parseBoard,
  setCardText,
} from './task-board.js'
import { archiveRange, headingsOf, isBlank, tidy, trimBlank } from './task-archive.js'
import { applyStatus, isArchiveTitle, repeatOnStatus } from './tasks.js'

// Legacy marker (ADR 0033, superseded): kept only for backwards compatibility.
const KINDS = { tipo: 'tarefas', type: 'tasks' }

const plain = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

/**
 * Whether the note has the legacy `tipo: tarefas` (or `type: tasks`) property.
 * Kept for backwards compatibility; tasks and the Board work on any note without it.
 */
export function isTaskNote(body) {
  const properties = propertyMap(body)
  return Object.entries(KINDS).some(
    ([key, value]) => plain(properties.get(key)?.value ?? '') === value,
  )
}

const STATUS_BY_COLUMN = {
  todo: ['fazer', 'a fazer', 'para fazer', 'pendente', 'pendentes', 'todo', 'to do', 'backlog'],
  doing: ['fazendo', 'em andamento', 'em progresso', 'doing', 'in progress'],
  waiting: ['esperando', 'aguardando', 'em espera', 'bloqueado', 'waiting', 'blocked'],
  done: [
    'feito',
    'feita',
    'feitos',
    'feitas',
    'concluido',
    'concluida',
    'concluidos',
    'concluidas',
    'done',
  ],
}

/** The task status a column stands for, from its title; null for a column of the person's own. */
export function columnStatus(title) {
  const name = plain(title)
  return (
    Object.keys(STATUS_BY_COLUMN).find((status) => STATUS_BY_COLUMN[status].includes(name)) ?? null
  )
}

export const DEFAULT_COLUMNS = {
  'pt-BR': ['Fazer', 'Fazendo', 'Esperando', 'Concluído'],
  en: ['To do', 'Doing', 'Waiting', 'Done'],
}

const DONE_SECTION_TITLE = {
  'pt-BR': 'Concluído',
  en: 'Done',
}

/** H2 sections that are columns (the archive is not one). */
const columnHeadings = (body) =>
  headingsOf(body.split('\n')).filter(
    (heading) => heading && heading.level === 2 && !isArchiveTitle(heading.title),
  )

// Keep the original Markdown editable, including deliberately empty board columns.
export function emptyDoneHeadings(body) {
  const empty = new Set()
  if (!body.includes('## ')) return empty
  const lines = body.split('\n')
  const headings = headingsOf(lines)
  headings.forEach((heading, i) => {
    if (heading?.level !== 2 || columnStatus(heading.title) !== 'done') return
    let end = i + 1
    while (end < lines.length && isBlank(lines[end])) end++
    if (end === lines.length || headings[end]?.level <= 2) empty.add(i)
  })
  return empty
}

/** Whether the note has at least one task outside code blocks and outside the archive. */
export function hasTasks(body) {
  return parseBoard(body).lanes.some((lane) => lane.cards.length > 0)
}

/**
 * Materializes the default H2 sections (`## Fazer`, `## Fazendo`, `## Esperando`, `## Concluído`)
 * in a note that has no H2 sections yet, distributing any existing loose tasks into the section
 * matching their status. Does not write `tipo: tarefas`.
 */
export function materializeBoardColumns(body, { language = 'pt-BR' } = {}) {
  if (columnHeadings(body).length) return body
  const columns = DEFAULT_COLUMNS[language] ?? DEFAULT_COLUMNS['pt-BR']
  const parsed = parseBoard(body)
  const looseCards = parsed.lanes.flatMap((lane) => lane.cards)
  const lines = body.split('\n')
  const archive = archiveRange(lines, headingsOf(lines))

  // Extract loose task blocks grouped by status column, preserving their order and subtasks.
  const buckets = new Map(BOARD_COLUMNS.map((status) => [status, []]))
  const removed = new Set()
  for (const card of looseCards) {
    const bucket = buckets.get(columnOf(card.status)) ?? buckets.get('todo')
    bucket.push(...trimBlank(lines.slice(card.line, card.last + 1)))
    for (let i = card.line; i <= card.last; i++) removed.add(i)
  }

  const limit = archive ? archive.start : lines.length
  const head = lines.slice(0, limit).filter((_, i) => !removed.has(i))
  while (head.length && isBlank(head.at(-1))) head.pop()
  const tail = archive ? lines.slice(archive.start) : []

  const sectionLines = []
  BOARD_COLUMNS.forEach((status, index) => {
    const title = columns[index]
    const items = buckets.get(status)
    sectionLines.push('', `## ${title}`)
    if (items.length) sectionLines.push('', ...items)
  })

  const out = [...head, ...sectionLines, ...(tail.length ? ['', ...tail] : [])]
  return tidy(out).join('\n') + '\n'
}

/**
 * Backwards-compatible alias for materializing board sections without writing `tipo: tarefas`.
 */
export function makeTaskNote(body, { language = 'pt-BR' } = {}) {
  return materializeBoardColumns(body, { language })
}

/**
 * The board columns of any note:
 * - When the note has H2 sections, each H2 section (except Archive) is a column.
 * - When the note has no H2 sections, returns virtual columns grouped by status
 *   (`Fazer`, `Fazendo`, `Esperando`, `Concluído`).
 */
export function boardColumns(body, { language = 'pt-BR' } = {}) {
  const { lanes, hasSections } = parseBoard(body)
  const titles = DEFAULT_COLUMNS[language] ?? DEFAULT_COLUMNS['pt-BR']
  const sections = lanes
    .filter((lane) => lane.heading >= 0)
    .map((lane) => ({ ...lane, status: columnStatus(lane.title), virtual: false }))
  const loose = lanes.filter((lane) => lane.heading < 0).flatMap((lane) => lane.cards)
  // Preserve an explicitly organized board. A lone completion section is also
  // generated by the editor, so it must not hide the default destinations.
  if (!loose.length && sections.some((c) => !c.status)) return sections
  const columns = [...sections]
  BOARD_COLUMNS.forEach((status, index) => {
    const cards = loose.filter((card) => columnOf(card.status) === status)
    const match = columns.find((c) => c.status === status)
    if (match) {
      match.cards.unshift(...cards)
      return
    }
    if (hasSections && !cards.length && status === 'waiting' && sections.some((c) => !c.status))
      return
    const position = columns.findIndex(
      (c) => (BOARD_COLUMNS.indexOf(c.status) === -1 ? 2 : BOARD_COLUMNS.indexOf(c.status)) > index,
    )
    columns.splice(position < 0 ? columns.length : position, 0, {
      title: titles[index],
      heading: -1,
      status,
      virtual: true,
      cards,
    })
  })
  return columns
}

/**
 * Moves a card to a column (an H2 title; '' for the tasks before any section), before the card
 * `before` or at the end. Virtual Fazer is the implicit lane above any H2.
 * A column with a known name also sets the card's status.
 */
export function moveCardToColumn(body, mark, column, before = null, options = {}) {
  const status = columnStatus(column) ?? undefined
  const repeated = status ? repeatOnStatus(body, mark, status) : { body, map: (at) => at }
  return settleOccurrence(
    placeCard(
      repeated.body,
      repeated.map(mark),
      column,
      before === null || before === undefined ? null : repeated.map(before),
      options,
    ),
    repeated.added,
  )
}

/** The next occurrence of a task finished in "Doing" or "Waiting" starts over in "To do". */
function settleOccurrence(body, added) {
  if (!added) return body
  const lines = body.split('\n')
  const { lanes } = parseBoard(body)
  for (const lane of lanes) {
    if (!['doing', 'waiting'].includes(columnStatus(lane.title))) continue
    const card = lane.cards.find((item) => lines[item.line] === added)
    if (!card) continue
    const todo = lanes.find((item) => columnStatus(item.title) === 'todo')
    return moveCardToLane(body, card.mark, todo?.title ?? '')
  }
  return body
}

function placeCard(body, mark, column, before, { virtual = false } = {}) {
  const status = columnStatus(column) ?? undefined
  if (virtual) {
    if (status === 'todo') return dropCard(body, mark, { status, before, laneTitle: '' })
    if (!status) return body
    const { lanes } = parseBoard(body)
    const source = lanes.flatMap((lane) => lane.cards).find((card) => card.mark === mark)
    if (!source || before === mark) return body
    const updated = columnOf(source.status) === status ? body : applyStatus(body, mark, status)
    const lines = updated.split('\n')
    const block = lines.slice(source.line, source.last + 1)
    const others = lanes
      .filter((lane) => lane.heading < 0)
      .flatMap((lane) => lane.cards)
      .filter((card) => card.mark !== mark && columnOf(card.status) === status)
    const index = others.findIndex((card) => card.mark === before)
    const items = others.map((card) => lines.slice(card.line, card.last + 1))
    items.splice(index < 0 ? items.length : index, 0, block)
    const removed = new Set()
    for (const card of [source, ...others]) {
      for (let i = card.line; i <= card.last; i++) removed.add(i)
    }
    const rest = lines.filter((_, i) => !removed.has(i))
    const headings = headingsOf(rest)
    const dest = headings.findIndex(
      (h) =>
        h?.level === 2 &&
        (isArchiveTitle(h.title) ||
          BOARD_COLUMNS.indexOf(columnStatus(h.title)) > BOARD_COLUMNS.indexOf(status)),
    )
    const at = dest < 0 ? rest.length : dest
    const head = rest.slice(0, at)
    const tail = rest.slice(at)
    while (head.length && isBlank(head.at(-1))) head.pop()
    return (
      [
        ...head,
        ...(head.length ? [''] : []),
        '## ' + column,
        '',
        ...items.flat(),
        ...(tail.length ? ['', ...tail] : []),
      ].join('\n') + (!tail.length && body.endsWith('\n') ? '\n' : '')
    )
  }
  return dropCard(body, mark, { status, laneTitle: column, before })
}

/** The H2 sections tasks can move to (the archive is not one), in file order. */
export const sectionTitles = (body) => columnHeadings(body).map((heading) => heading.title)

/**
 * Moves the tasks on lines `from`..`to` to the end of section `title`. A section with a known
 * status name also updates their status, regardless of frontmatter.
 */
export function moveTasksToSection(body, from, to, title) {
  const status = columnStatus(title) ?? undefined
  if (status !== 'done') return moveTasksToLane(body, from, to, title, status)
  const cards = parseBoard(body)
    .lanes.flatMap((lane) => lane.cards)
    .filter((card) => card.line <= to && card.last >= from && columnOf(card.status) !== 'done')
  // The new occurrences wait after the last moved task, outside the lines that move.
  const added = []
  const lines = body.split('\n')
  for (const card of cards) {
    const block = lines.slice(card.line, card.last + 1).join('\n')
    const next = repeatOnStatus(
      block,
      card.mark - lines.slice(0, card.line).join('\n').length - (card.line ? 1 : 0),
      'done',
    )
    if (next.added) added.push(...next.body.slice(block.length + 1).split('\n'))
  }
  if (!added.length) return moveTasksToLane(body, from, to, title, status)
  const last = Math.max(...cards.map((card) => card.last))
  lines.splice(last + 1, 0, ...added)
  return moveTasksToLane(lines.join('\n'), from, last, title, status)
}

/** Appends a new H2 section before `## Arquivo` (or at the end of the note). */
function appendSection(body, title) {
  const lines = body.split('\n')
  const headings = headingsOf(lines)
  const archive = archiveRange(lines, headings)
  const limit = archive ? archive.start : lines.length
  const head = lines.slice(0, limit)
  while (head.length && isBlank(head.at(-1))) head.pop()
  const tail = archive ? lines.slice(archive.start) : []
  const out = [...head, '', `## ${title}`, ...(tail.length ? ['', ...tail] : [])]
  return tidy(out).join('\n') + (body.endsWith('\n') || !body.trim() ? '\n' : '')
}

/** Adds a new H2 column before `## Arquivo` (or at the end). Ignores empty or duplicate titles. */
export function addBoardColumn(body, title) {
  const clean = String(title ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean || isArchiveTitle(clean)) return body
  if (columnHeadings(body).some((h) => plain(h.title) === plain(clean))) return body
  return appendSection(body, clean)
}

/** Renames an existing H2 column heading in place. Ignores empty, unchanged or duplicate titles. */
export function renameBoardColumn(body, oldTitle, newTitle) {
  const clean = String(newTitle ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!oldTitle || !clean || isArchiveTitle(clean)) return body
  if (plain(oldTitle) !== plain(clean)) {
    if (columnHeadings(body).some((h) => plain(h.title) === plain(clean))) return body
  } else if (oldTitle === clean) {
    return body
  }
  const lines = body.split('\n')
  const headings = headingsOf(lines)
  const archive = archiveRange(lines, headings)
  const limit = archive ? archive.start : lines.length
  const index = headings.findIndex(
    (h, i) => h && h.level === 2 && h.title === oldTitle && i < limit,
  )
  if (index < 0) return body
  lines[index] = `## ${clean}`
  return lines.join('\n')
}

/**
 * Reorders H2 columns by moving the entire section `fromTitle` to the position of `toTitle`,
 * preserving any preamble before the first H2 and keeping `## Arquivo` at the end.
 */
export function reorderBoardColumns(body, fromTitle, toTitle) {
  if (!fromTitle || !toTitle || fromTitle === toTitle) return body
  const lines = body.split('\n')
  const headings = headingsOf(lines)
  const archive = archiveRange(lines, headings)
  const limit = archive ? archive.start : lines.length

  const sectionStarts = []
  for (let i = 0; i < limit; i++) {
    if (headings[i]?.level === 2 && !isArchiveTitle(headings[i].title)) {
      sectionStarts.push({ title: headings[i].title, start: i })
    }
  }
  if (sectionStarts.length < 2) return body
  const fromIdx = sectionStarts.findIndex((s) => s.title === fromTitle)
  const toIdx = sectionStarts.findIndex((s) => s.title === toTitle)
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return body

  const sections = sectionStarts.map((s, idx) => {
    const end = idx + 1 < sectionStarts.length ? sectionStarts[idx + 1].start : limit
    return { title: s.title, lines: trimBlank(lines.slice(s.start, end)) }
  })

  const [moved] = sections.splice(fromIdx, 1)
  sections.splice(toIdx, 0, moved)

  const preamble = trimBlank(lines.slice(0, sectionStarts[0].start))
  const tail = archive ? trimBlank(lines.slice(archive.start)) : []

  const out = [...preamble]
  for (const section of sections) {
    if (out.length) out.push('')
    out.push(...section.lines)
  }
  if (tail.length) {
    if (out.length) out.push('')
    out.push(...tail)
  }
  return tidy(out).join('\n') + (body.endsWith('\n') ? '\n' : '')
}

/**
 * Applies a task status change and, for top-level tasks, keeps status and H2 sections in sync:
 * - When `moveCompleted` is enabled and the task becomes `done`/`canceled`, moves it (with its
 *   indented subtasks/lines) to the done section (`## Concluído` / `## Feito` / `## Done`),
 *   creating `## Concluído` (or `## Done`) at the end if missing.
 * - When `moveCompleted` is enabled and a task inside a done section is reopened (`todo`/`doing`/
 *   `waiting`), moves it back to the matching status section or the first open section (or before
 *   the done section if no open section exists).
 * - When the note has an H2 section matching a non-done status (`todo`/`doing`/`waiting`), moves
 *   the task to that section.
 * Subtasks only update their own status and stay under their parent task.
 */
export function applyTaskStatusChange(body, mark, nextStatus, options = {}) {
  const repeated = repeatOnStatus(body, mark, nextStatus, options)
  const result = changeStatusAndSection(repeated.body, repeated.map(mark), nextStatus, options)
  return { ...result, body: settleOccurrence(result.body, repeated.added) }
}

/**
 * Saves everything edited in a card at once: subtasks, text and, last, the status, which can move
 * the card. `card` is the one that was opened: if the note changed meanwhile, it is found again by
 * its content, and null is returned when it is no longer there (or no longer unique).
 */
export function saveCard(body, card, { text, status, children = {} }, options = {}) {
  const same = (item) =>
    item.text === card.text &&
    item.status === card.status &&
    item.children.length === card.children.length &&
    item.children.every((child, i) => child.text === card.children[i].text)
  const cards = parseBoard(body)
    .lanes.flatMap((lane) => lane.cards)
    .filter(same)
  const found = cards.find((item) => item.mark === card.mark) ?? (cards.length === 1 && cards[0])
  if (!found) return null
  let next = body
  // From the last to the first, so the earlier marks stay valid.
  for (let i = card.children.length - 1; i >= 0; i--) {
    const value = children[card.children[i].mark]
    if (value && value !== card.children[i].status)
      next = applyTaskStatusChange(next, found.children[i].mark, value, options).body
  }
  if (text !== undefined && text !== card.text) next = setCardText(next, found.mark, text)
  if (status && status !== card.status)
    return applyTaskStatusChange(next, found.mark, status, options)
  return { body: next, moved: false, targetSection: null }
}

function changeStatusAndSection(
  body,
  mark,
  nextStatus,
  { moveCompleted = true, language = 'pt-BR', dates, date } = {},
) {
  const parsed = parseBoard(body)
  let currentLane = null
  let card = null
  for (const lane of parsed.lanes) {
    const found = lane.cards.find((item) => item.mark === mark)
    if (found) {
      currentLane = lane
      card = found
      break
    }
  }

  const statusOptions = dates !== undefined || date !== undefined ? { dates, date } : undefined
  const updated = applyStatus(body, mark, nextStatus, statusOptions)
  if (updated === body) return { body, moved: false, targetSection: null }
  // Subtask or unrecognized mark: status updated in place without moving.
  if (!card) return { body: updated, moved: false, targetSection: null }

  // Find the updated mark (line stays the same after status change).
  const updatedCard = parseBoard(updated)
    .lanes.flatMap((lane) => lane.cards)
    .find((item) => item.line === card.line)
  if (!updatedCard) return { body: updated, moved: false, targetSection: null }

  const sections = columnHeadings(updated)
  const currentStatus = columnStatus(currentLane.title)
  const nextColumn = columnOf(nextStatus)

  // Case 1: Task completed or canceled with auto-move enabled.
  if (nextColumn === 'done' && moveCompleted) {
    if (currentStatus === 'done') return { body: updated, moved: false, targetSection: null }
    const existingDone = sections.find((h) => columnStatus(h.title) === 'done')
    let targetTitle = existingDone?.title
    let base = updated
    if (!targetTitle) {
      targetTitle = DONE_SECTION_TITLE[language] ?? DONE_SECTION_TITLE['pt-BR']
      base = appendSection(updated, targetTitle)
    }
    const movedBody = moveCardToLane(base, updatedCard.mark, targetTitle)
    return { body: movedBody, moved: movedBody !== updated, targetSection: targetTitle }
  }

  // Case 2: Task reopened from a done section with auto-move enabled.
  if (currentStatus === 'done' && nextColumn !== 'done' && moveCompleted) {
    const matching = sections.find((h) => columnStatus(h.title) === nextColumn)
    const firstOpen = sections.find((h) => !columnStatus(h.title))
    const targetTitle = matching?.title ?? firstOpen?.title ?? ''
    const movedBody = moveCardToLane(updated, updatedCard.mark, targetTitle)
    return { body: movedBody, moved: movedBody !== updated, targetSection: targetTitle || null }
  }

  // Case 3: Bidirectional sync for non-done statuses when the note has a matching H2 section.
  if (nextColumn !== 'done' && sections.length > 0) {
    const matching = sections.find((h) => columnStatus(h.title) === nextColumn)
    if (matching && matching.title !== currentLane.title) {
      const movedBody = moveCardToLane(updated, updatedCard.mark, matching.title)
      return { body: movedBody, moved: movedBody !== updated, targetSection: matching.title }
    }
  }

  return { body: updated, moved: false, targetSection: null }
}

/**
 * What the summary under the title of a note with tasks shows: the optional creation date
 * (the `criada` property), the last change and the task count of each column.
 * Null for notes without tasks.
 */
export function taskSummary(body, modifiedAt, { language = 'pt-BR' } = {}) {
  if (!hasTasks(body)) return null
  const created = /^(\d{4})-(\d{2})-(\d{2})$/.exec(propertyMap(body).get('criada')?.value ?? '')
  const columns = boardColumns(body, { language })
  const hidden = emptyDoneHeadings(body)
  return {
    created: created ? new Date(+created[1], +created[2] - 1, +created[3]) : null,
    modified: Number.isFinite(modifiedAt) ? new Date(modifiedAt) : null,
    columns: columns
      .filter(
        (column) =>
          column.title &&
          (!column.virtual || column.cards.length > 0) &&
          !hidden.has(column.heading),
      )
      .map((column) => ({ title: column.title, count: column.cards.length })),
  }
}
