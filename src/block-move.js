import { tabBlocks } from './note-tabs.js'
import { readCallout } from './callout.js'
import { accordionBlocks } from './accordion.js'
import { blockColorMetadata } from './document-colors.js'
import { markdownTree } from './markdown-model.js'
import { columnBlocks } from './columns.js'

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/
const TASK_ITEM = /^\s*[-*+]\s+\[[ xX~?-]\](?:\s|$)/
const TABLE_FLAGS = /^<!--\s*sloth:table\b/

function kindOf(node, list, firstLine = '') {
  if (node.type === 'heading') return `h${node.depth}`
  if (node.type === 'listItem')
    return node.checked != null || TASK_ITEM.test(firstLine)
      ? 'task'
      : list.ordered
        ? 'numbered'
        : 'list'
  if (node.type === 'code') return 'code'
  if (node.type === 'blockquote') return 'quote'
  if (node.type === 'table') return 'table'
  if (node.type === 'paragraph') return 'p'
  return 'other'
}

/**
 * The blocks a handle can act on, as 1-based line ranges: each top-level node,
 * except that lists split into their items (nested items stay with their
 * parent). The note title on line 1 is not a block, unless `title` is false (a column's text).
 * A columns layout is one block: its markers and columns move together.
 */
export function documentBlocks(text, { title = true } = {}) {
  const blocks = []
  const tree = markdownTree(text)
  const accordions = accordionBlocks(text, tree)
  const tabs = text.includes('<!-- sloth:tabs -->') ? tabBlocks(text, tree) : []
  const lineOf = (offset) => text.slice(0, offset).split('\n').length
  const layouts = text.includes('<!-- sloth:columns -->')
    ? columnBlocks(text).map((block) => ({ first: lineOf(block.from), last: lineOf(block.to) }))
    : []
  for (const node of tree.children) {
    if (!node.position) continue
    const line = node.position.start.line
    const layout = layouts.find((block) => line >= block.first && line <= block.last)
    if (layout) {
      if (line === layout.first) blocks.push({ ...layout, kind: 'columns', depth: 0 })
      continue
    }
    const tab = tabs.findLast((block) => line >= block.line && line <= block.end)
    if (tab) {
      if (line === tab.line) blocks.push({ first: line, last: tab.end, kind: 'tabs', depth: 0 })
      continue
    }
    const accordion = accordions.findLast((block) => line >= block.line && line <= block.end)
    if (accordion) {
      if (line === accordion.line)
        blocks.push({
          first: line,
          last: accordion.end,
          anchor: accordion.titleEnd,
          kind: 'accordion',
          depth: 0,
        })
      continue
    }
    const items = node.type === 'list' ? node.children : [node]
    for (const item of items) {
      const first = item.position.start.line
      const last = item.position.end.line
      if (title && first === 1 && item.type === 'heading' && item.depth === 1) continue
      blocks.push({
        first,
        last,
        kind: readCallout(text, item) ? 'callout' : kindOf(item, node, lineAt(text, first)),
        depth: item.depth ?? 0,
      })
    }
  }
  // A table's header comment belongs to the table.
  for (let index = blocks.length - 1; index > 0; index--) {
    const block = blocks[index - 1]
    if (blocks[index].kind === 'table' && block.first === block.last)
      if (block.last === blocks[index].first - 1 && TABLE_FLAGS.test(lineAt(text, block.first)))
        blocks.splice(index - 1, 2, { ...blocks[index], first: block.first })
  }
  for (let index = blocks.length - 2; index >= 0; index--) {
    const block = blocks[index]
    if (
      block.first === block.last &&
      blockColorMetadata(lineAt(text, block.first)) &&
      blocks[index + 1].first === block.last + 2
    )
      blocks.splice(index, 2, { ...blocks[index + 1], first: block.first })
  }
  return blocks
}

/** The last line of the list that ends right above `before` (blank lines apart), or 0. */
function listEndAbove(text, before) {
  const lines = text.split('\n')
  let line = before - 1
  if (line < 1 || lines[line - 1].trim()) return 0
  while (line >= 1 && !lines[line - 1].trim()) line--
  const block = documentBlocks(text).find((item) => item.last === line)
  return block && ['list', 'task', 'numbered'].includes(block.kind) ? line : 0
}

const outside = (line, first, last) => line > 0 && (line < first || line > last)

function lineAt(text, number) {
  return text.split('\n')[number - 1] ?? ''
}

/**
 * Moves lines `first..last` so they start at line `before` (or the end when
 * `before` is past the last line). Blank lines keep blocks apart, except
 * between list items, which stay in one list. Returns CodeMirror changes in
 * the original document's offsets, plus where the moved text starts in the
 * original coordinates (`insertAt`) and how many characters come before it
 * inside the insertion (`lead`), or null when nothing would move.
 */
export function moveBlockChanges(text, first, last, before) {
  const lines = text.split('\n')
  const count = lines.length
  const offset = (number) => {
    let position = 0
    for (let index = 1; index < number; index++) position += lines[index - 1].length + 1
    return position
  }
  const blank = (number) => number >= 1 && number <= count && !lines[number - 1].trim()
  const listItem = (number) => number >= 1 && number <= count && LIST_ITEM.test(lines[number - 1])
  const chunkIsList = listItem(first)
  const chunkIsRule =
    markdownTree(lines.slice(first - 1, last).join('\n')).children[0]?.type === 'thematicBreak'
  const compactRule = chunkIsRule && !blank(first - 1)
  // A rule is already a block boundary. After a list or heading it needs no
  // empty line; after prose, keep one so "---" cannot become a setext heading.
  const tightRuleBefore = (number) =>
    compactRule && (listItem(number) || /^ {0,3}#{1,6}(?:\s|$)/.test(lines[number - 1] ?? ''))
  // Dropping onto itself, or into the blank line right after it, changes nothing.
  const end = blank(last + 1) ? last + 1 : last
  if (before >= first && before <= end + 1 && before <= count) return null

  // Remove the block. A blank line goes with it only when it had blank lines
  // (or the document edge) on both sides, so nothing gets glued together.
  let from = offset(first)
  let to = offset(last) + lines[last - 1].length
  const blankAbove = first === 1 || blank(first - 1)
  const onlyBlanksAfter = lines.slice(last).every((line) => !line.trim())
  if (onlyBlanksAfter && first > 2 && blank(first - 1)) from = offset(first - 1) - 1
  else if (blank(last + 1) && blankAbove)
    to = offset(last + 1) + lines[last].length + (last + 1 < count ? 1 : 0)
  else if (last < count) to += 1
  // The last block also takes the blank line above it, so no blank line trails.
  else if (first > 2 && blank(first - 1)) from = offset(first - 1) - 1
  else if (first > 1) from -= 1

  const chunk = lines.slice(first - 1, last).join('\n')
  let insert
  let insertAt
  let lead = 0
  if (before > count) {
    // At the end: right after the last line with text that is not moving.
    let previous = count
    while (previous > last && blank(previous)) previous--
    if (previous <= last) return null
    const tight = (chunkIsList && listItem(previous)) || tightRuleBefore(previous)
    insertAt = offset(previous) + lines[previous - 1].length
    insert = (tight ? '\n' : '\n\n') + chunk
    lead = tight ? 1 : 2
  } else if (chunkIsList && outside(listEndAbove(text, before), first, last)) {
    // Dropped right below a list (the blank line after it): the item joins that list instead of
    // starting a new one, which would add a gap between the items.
    const previous = listEndAbove(text, before)
    insertAt = offset(previous) + lines[previous - 1].length
    insert = '\n' + chunk
    lead = 1
  } else {
    const previous = before - 1
    const tightBefore = (chunkIsList && listItem(previous)) || tightRuleBefore(previous)
    const tightAfter = compactRule || (chunkIsList && listItem(before))
    insertAt = offset(before)
    const head = previous >= 1 && !blank(previous) && !tightBefore ? '\n' : ''
    // A blank line already at the drop point keeps the next block apart.
    insert = head + chunk + '\n' + (tightAfter || blank(before) ? '' : '\n')
    lead = head.length
  }
  return {
    changes: [
      { from, to },
      { from: insertAt, insert },
    ],
    insertAt,
    lead,
  }
}
