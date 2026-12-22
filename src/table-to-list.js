import { tableGroupDetails } from './markdown-table.js'
import { decodeCell, tableValues } from './table-sheet.js'

/** Separates the columns in a list item; "Converter em tabela" splits on it to come back. */
export const COLUMN_SEPARATOR = ' — '

// The header "Converter em tabela" makes up when the list has none.
const MADE_UP_HEADER = /^(?:|Item|Detalhes|Coluna \d+)$/
const LIST_MARKER = /^(?:[-*+]|\d+[.)])\s+/
const TASK = /^(?:[-*+]\s+)?(\[[^\]]\]\s+)/
// Text that would start a list, heading or quote of its own after the item's marker.
const BLOCK_START = /^(?:([-*+>]|#{1,6})(?=\s|$)|(\d+)([.)])(?=\s|$))/

const escapeStart = (text) =>
  text.replace(BLOCK_START, (_, mark, number, dot) => (mark ? `\\${mark}` : `${number}\\${dot}`))

const bold = (text) => (!text || /\*\*|__/.test(text) ? text : `**${text}**`)

const joinColumns = (values) => {
  const last = values.findLastIndex(Boolean)
  // An empty column in the middle keeps its place, so the next ones do not change meaning.
  return values.slice(0, last + 1).join(COLUMN_SEPARATOR)
}

function rowItems(cells, indent) {
  const nested = []
  let task = ''
  const values = cells.map((cell, column) => {
    const lines = decodeCell(cell)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const isTask = TASK.test(lines[0] ?? '')
    if (column === 0 && isTask) task = lines[0].match(TASK)[1]
    // A cell with several lines, or a task in another column, goes under the item, line by line.
    else if (column > 0 && (lines.length > 1 || isTask)) {
      nested.push(...lines)
      return null
    }
    if (column === 0) nested.push(...lines.slice(1))
    const text = lines[0] ?? ''
    if (column > 0) return text
    return isTask ? text.replace(TASK, '') : escapeStart(text.replace(/^[-*+]\s+/, ''))
  })
  const text = joinColumns(values.filter((value) => value !== null))
  if (!text && !task && !nested.length) return []
  return [
    `${indent}- ${task}${text}`.trimEnd(),
    ...nested.map((line) => {
      const own = line.match(TASK)
      return `${indent}    - ${own ? own[1] + line.replace(TASK, '') : line.replace(LIST_MARKER, '')}`
    }),
  ]
}

/**
 * The lines of a list with one item per table row, or null when the lines are not a table.
 * `valueAt(row, column)` may give the text to show in place of a cell (a formula's result).
 */
export function tableToList(lines, { headerRow = true, valueAt = () => null } = {}) {
  if (!tableGroupDetails(lines, 0)) return null
  const indent = lines[0].match(/^\s*/)[0]
  const rows = tableValues(lines).map((cells, row) =>
    cells.map((cell, column) => valueAt(row, column) ?? cell),
  )
  const header = headerRow ? rows.shift() : null
  const items = rows.flatMap((cells) => rowItems(cells, indent))
  if (!header || header.every((cell) => MADE_UP_HEADER.test(cell)))
    return items.length ? items : [`${indent}- `]
  const title = joinColumns(header.map((cell) => bold(decodeCell(cell).replace(/\s*\n\s*/g, ' '))))
  return items.length ? [indent + title, '', ...items] : [indent + title]
}
