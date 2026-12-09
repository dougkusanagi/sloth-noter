import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import { parseBoard } from '../task-board.js'
import { taskDueState } from '../task-dates.js'

export const EMPTY_TASK_FILTER = { query: '', onlyDue: false, hideDone: false }

export const setTaskFilter = StateEffect.define()

const hiddenLine = Decoration.line({ class: 'cm-task-filtered-out' })

export function isTaskFilterActive(filter) {
  return Boolean(filter?.query?.trim() || filter?.onlyDue || filter?.hideDone)
}

function buildDecorations(doc, filter) {
  if (!isTaskFilterActive(filter)) return Decoration.none
  const q = (filter.query ?? '').trim().toLowerCase()
  const { lanes } = parseBoard(doc.toString())
  const ranges = []
  for (const lane of lanes) {
    for (const card of lane.cards) {
      let visible = true
      if (filter.hideDone && (card.status === 'done' || card.status === 'canceled')) {
        visible = false
      }
      if (visible && filter.onlyDue) {
        const due = taskDueState(card.text)
        if (due !== 'today' && due !== 'overdue') visible = false
      }
      if (visible && q) {
        const hay = [card.text, ...card.children.map((c) => c.text)].join(' ').toLowerCase()
        if (!hay.includes(q)) visible = false
      }
      if (!visible) {
        for (let lineIdx = card.line; lineIdx <= card.last; lineIdx++) {
          const lineNo = lineIdx + 1
          if (lineNo >= 1 && lineNo <= doc.lines) {
            ranges.push(hiddenLine.range(doc.line(lineNo).from))
          }
        }
      }
    }
  }
  return Decoration.set(ranges, true)
}

export const taskFilterField = StateField.define({
  create() {
    return { filter: EMPTY_TASK_FILTER, decorations: Decoration.none }
  },
  update(value, tr) {
    let filter = value.filter
    let changed = tr.docChanged
    for (const effect of tr.effects) {
      if (effect.is(setTaskFilter)) {
        filter = effect.value
        changed = true
      }
    }
    if (!changed) return value
    return { filter, decorations: buildDecorations(tr.state.doc, filter) }
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
})
