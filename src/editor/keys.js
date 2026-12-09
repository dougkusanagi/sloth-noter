import { EditorSelection } from '@codemirror/state'
import { historyKeymap, insertNewlineKeepIndent, redo } from '@codemirror/commands'
import { runScopeHandlers, ViewPlugin } from '@codemirror/view'
import { wrapSelection } from '../wrap-selection.js'
import { continueBlock } from '../continue-block.js'
import { listIndentChanges } from '../list-indent.js'
import { moveListItems } from '../list-move.js'
import { moveSectionBy } from '../section-move.js'
import { foldRange, isFolded, refoldAfterMove } from './folding.js'
import { headingSections } from '../sections.js'
import { TASK_PREFIX } from '../tasks.js'

// CodeMirror binds Ctrl+Shift+Z to redo only on Linux and macOS; every editor accepts it here.
export const historyKeys = [
  ...historyKeymap,
  { key: 'Mod-Shift-z', run: redo, preventDefault: true },
]

export function wrapSelectedText(event, view) {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return false
  const ranges = view.state.selection.ranges
  if (!ranges.some((range) => !range.empty)) return false
  const changes = [],
    selections = []
  for (const range of ranges) {
    const wrapped = wrapSelection(
      view.state.doc.sliceString(range.from, range.to),
      0,
      range.to - range.from,
      event.key,
    )
    if (!wrapped) return false
    changes.push({ from: range.from, to: range.to, insert: wrapped.insert })
  }
  let offset = 0
  for (let index = 0; index < ranges.length; index++) {
    const range = ranges[index],
      insert = changes[index].insert
    selections.push(
      EditorSelection.range(range.from + offset + 1, range.from + offset + insert.length - 1),
    )
    offset += insert.length - (range.to - range.from)
  }
  view.dispatch({
    changes,
    selection: EditorSelection.create(selections, view.state.selection.mainIndex),
    userEvent: 'lista',
  })
  event.preventDefault()
  return true
}

export function continueList(view) {
  if (
    view.state.readOnly ||
    view.state.selection.ranges.length !== 1 ||
    !view.state.selection.main.empty
  )
    return false
  const continued = continueBlock(view.state.doc.toString(), view.state.selection.main.head)
  if (!continued) return false
  view.dispatch({
    changes: { from: continued.from, to: continued.to, insert: continued.insert },
    selection: { anchor: continued.cursor },
    scrollIntoView: true,
    userEvent: 'lista',
  })
  return true
}

export const breakLine = (view) => !view.state.readOnly && insertNewlineKeepIndent(view)

export const androidShiftEnter = ViewPlugin.define((view) => {
  if (!/\bAndroid\b/.test(navigator.userAgent)) return {}
  const handle = (event) => {
    if (
      event.target !== view.contentDOM ||
      event.defaultPrevented ||
      event.isComposing ||
      view.composing ||
      event.key !== 'Enter' ||
      !event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    // CodeMirror's delayed Android Enter drops modifiers. Route the hardware key first.
    if (runScopeHandlers(view, event, 'editor')) event.preventDefault()
  }
  view.contentDOM.addEventListener('keydown', handle, true)
  return { destroy: () => view.contentDOM.removeEventListener('keydown', handle, true) }
})

export function navigateToFence(view, direction) {
  if (view.state.selection.ranges.length !== 1 || !view.state.selection.main.empty) return false
  const { head } = view.state.selection.main
  const line = view.state.doc.lineAt(head)
  const next = line.number + direction
  if (next < 1 || next > view.state.doc.lines) return false
  const target = view.state.doc.line(next)
  const enteringFence = target.text.startsWith('```')
  if (!enteringFence && !line.text.startsWith('```')) return false
  // Fence markers change size and visibility with the selection. Use the
  // adjacent document line on that boundary instead of relying on its geometry.
  const column = enteringFence ? 0 : Math.min(head - line.from, target.length)
  view.dispatch({ selection: { anchor: target.from + column }, scrollIntoView: true })
  return true
}

export function navigateEmptyTask(view, direction) {
  if (view.state.selection.ranges.length !== 1 || !view.state.selection.main.empty) return false
  const { head } = view.state.selection.main
  const line = view.state.doc.lineAt(head)
  const task = TASK_PREFIX.exec(line.text)
  if (!task || line.text.slice(task[0].length).trim()) return false
  const next = line.number + direction
  if (next < 1 || next > view.state.doc.lines) return false
  const target = view.state.doc.line(next)
  const targetTask = TASK_PREFIX.exec(target.text)
  // An empty task line holds only non-editable widgets; WebKit's native vertical
  // caret movement can skip sibling task lines above/below it.
  const anchor = targetTask ? target.from + targetTask[0].length : target.from
  view.dispatch({ selection: { anchor }, scrollIntoView: true })
  return true
}

/** Tab / Shift+Tab on list items. Swallows the key on a list so focus stays in the editor. */
export function indentList(view, outdent = false) {
  const { from, to } = view.state.selection.main
  if (view.state.selection.ranges.length !== 1) return false
  const changes = listIndentChanges(view.state.doc.toString(), from, to, outdent)
  if (!changes) return false
  if (changes.length) view.dispatch({ changes, userEvent: 'lista' })
  return true
}

/** Keep the cursor/selection on the item as its entire subtree moves. */
export function moveList(view, direction) {
  if (view.state.selection.ranges.length !== 1) return false
  const { anchor, head } = view.state.selection.main
  // A single-line caret/selection on a heading moves the whole section instead.
  const first = view.state.doc.lineAt(anchor)
  if (first.number === view.state.doc.lineAt(head).number) {
    const movedHeading = moveSectionBy(view.state.doc.toString(), first.number, direction)
    if (movedHeading) {
      if (movedHeading.changes.length) {
        // The fold belongs to the section; it travels with the move.
        const section = headingSections(view.state.doc.toString()).find(
          (heading) => heading.line === first.number,
        )
        const range = section && foldRange(view.state, section)
        const folded = range && isFolded(view.state, range.from)
        view.dispatch({
          changes: movedHeading.changes,
          selection: EditorSelection.single(movedHeading.anchor, movedHeading.head),
          scrollIntoView: true,
          userEvent: 'secao',
        })
        if (folded) refoldAfterMove(view, movedHeading.anchor)
      }
      return true
    }
  }
  const moved = moveListItems(view.state.doc.toString(), anchor, head, direction)
  if (!moved) return false
  if (moved.changes.length)
    view.dispatch({
      changes: moved.changes,
      selection: EditorSelection.single(moved.anchor, moved.head),
      scrollIntoView: true,
      userEvent: 'lista',
    })
  return true
}
