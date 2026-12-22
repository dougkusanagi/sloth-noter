import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import { matchesTaskFilter, parseBoard } from '../task-board.js'

export const EMPTY_TASK_FILTER = { query: '', onlyDue: false, hideDone: false }

export const setTaskFilter = StateEffect.define()

const hiddenLine = Decoration.line({ class: 'cm-task-filtered-out' })

export function isTaskFilterActive(filter) {
  return Boolean(filter?.query?.trim() || filter?.onlyDue || filter?.hideDone)
}

function buildDecorations(doc, filter) {
  if (!isTaskFilterActive(filter)) return Decoration.none
  const { lanes } = parseBoard(doc.toString())
  const ranges = []
  for (const lane of lanes) {
    for (const card of lane.cards) {
      if (!matchesTaskFilter(card, filter)) {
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
