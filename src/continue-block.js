import { markdownTree, walk } from './markdown-model.js'
import { TASK_PREFIX } from './tasks.js'

const listMarker = /^([ \t]*)([-*+]|\d+[.)])([ \t]+)/

function paragraphBelow(text, lineEnd) {
  // When the next block touches this one, reserve a separator below the new paragraph too.
  // An existing blank line or the end of the note already leaves room for the caret.
  const nextLine = text.slice(lineEnd + 1).split('\n', 1)[0]
  const insert = nextLine.trim() ? '\n\n\n' : '\n\n'
  return { from: lineEnd, to: lineEnd, insert, cursor: lineEnd + 2 }
}

export function continueBlock(text, position) {
  const lineStart = position === 0 ? 0 : text.lastIndexOf('\n', position - 1) + 1
  const nextBreak = text.indexOf('\n', position)
  const lineEnd = nextBreak < 0 ? text.length : nextBreak
  const tree = markdownTree(text)
  // Enter in ordinary text starts a new paragraph; Shift+Enter keeps a line break.
  const paragraph = tree.children.find(
    (node) =>
      node.type === 'paragraph' &&
      position >= node.position.start.offset &&
      position <= node.position.end.offset,
  )
  // A fenced code block at the top level: Enter on its fence lines acts on the block as a whole.
  const fenced = tree.children.find(
    (node) =>
      node.type === 'code' &&
      position >= node.position.start.offset &&
      position <= node.position.end.offset &&
      /^\s*(`{3,}|~{3,})/.test(text.slice(node.position.start.offset)),
  )
  const onClosingFence =
    fenced &&
    lineEnd === fenced.position.end.offset &&
    lineStart > fenced.position.start.offset &&
    /^\s*(`{3,}|~{3,})\s*$/.test(text.slice(lineStart, lineEnd))
  // Anywhere on the closing fence (the arrow keys put the cursor at its start), Enter starts a new
  // paragraph below the block, apart from it by the standard gap. It never adds a line to the code.
  if (onClosingFence) return paragraphBelow(text, lineEnd)
  // At the start of a line, a plain line break already leaves an empty line before the text.
  if (paragraph && position > lineStart && text.slice(lineStart, lineEnd).trim())
    return position === lineEnd && position === paragraph.position.end.offset
      ? paragraphBelow(text, lineEnd)
      : { from: position, to: position, insert: '\n\n', cursor: position + 2 }
  // At the start of a paragraph, Enter leaves an empty paragraph above it, kept apart from both
  // neighbours by the standard gap, so text typed there is a paragraph of its own. Below the note
  // title, the plain line break is kept: that line is the subtitle.
  // At the start of a code block's opening fence, the same empty paragraph goes above the block.
  const block = paragraph ?? (fenced && position === fenced.position.start.offset ? fenced : null)
  if (block && position === lineStart && position === block.position.start.offset) {
    const above = tree.children.filter((node) => node.position.end.line < block.position.start.line)
    const previous = above.at(-1)
    if (previous && !(previous.type === 'heading' && previous.depth === 1)) {
      const blankAbove = !text
        .slice(text.lastIndexOf('\n', lineStart - 2) + 1, lineStart - 1)
        .trim()
      const insert = blankAbove ? '\n\n' : '\n\n\n'
      return { from: position, to: position, insert, cursor: position + insert.length }
    }
  }
  let code = null
  let itemStart = null
  walk(tree, (node) => {
    if (
      node.type === 'code' &&
      position >= node.position.start.offset &&
      position <= node.position.end.offset
    )
      code = node
    if (
      node.type === 'listItem' &&
      node.position.start.offset < lineStart &&
      node.children.some(
        (child) =>
          child.type === 'paragraph' &&
          child.position.start.offset <= lineEnd &&
          child.position.end.offset >= lineStart,
      )
    )
      itemStart = text.lastIndexOf('\n', node.position.start.offset - 1) + 1
  })
  // Enter after a closing fence starts a new paragraph below the block, like in a paragraph.
  if (
    code &&
    position === code.position.end.offset &&
    lineStart > code.position.start.offset &&
    /^\s*(`{3,}|~{3,})\s*$/.test(text.slice(lineStart, lineEnd))
  )
    return paragraphBelow(text, lineEnd)
  if (code) return null
  const line = text.slice(lineStart, lineEnd)
  const ownMarker = listMarker.exec(line)
  const itemLine = ownMarker
    ? line
    : itemStart === null
      ? ''
      : text.slice(itemStart).split('\n', 1)[0]
  const list = ownMarker ?? listMarker.exec(itemLine)
  if (list) {
    const task = TASK_PREFIX.exec(itemLine)
    const contentStart =
      lineStart + (ownMarker ? (task ?? list)[0].length : line.match(/^[ \t]*/)[0].length)
    if (position < contentStart) return null
    if (ownMarker && !text.slice(contentStart, lineEnd).trim())
      return { from: lineStart, to: lineEnd, insert: '', cursor: lineStart }
    const [, indent, marker, space] = list
    const nextMarker = marker.replace(/^\d+/, (digits) => String(Number(digits) + 1))
    const from =
      position === lineEnd
        ? position
        : position - text.slice(contentStart, position).match(/[ \t]*$/)[0].length
    const to = position + text.slice(position, lineEnd).match(/^[ \t]*/)[0].length
    const insert = `\n${indent}${nextMarker}${space}${task ? '[ ] ' : ''}`
    return { from, to, insert, cursor: from + insert.length }
  }
  const quote = position === lineEnd && line.match(/^([ \t]*> )(.*)$/)
  if (!quote) return null
  if (!quote[2].trim()) return { from: lineStart, to: lineEnd, insert: '', cursor: lineStart }
  const insert = `\n${quote[1]}`
  return { from: position, to: position, insert, cursor: position + insert.length }
}
