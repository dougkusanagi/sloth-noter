import { toast } from 'sonner'
import { StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { createRoot } from 'react-dom/client'
import { tabBlocks } from '../note-tabs.js'
import { Markdown } from '../markdown.jsx'
import { t } from '../i18n.js'
import { taskNotes } from './live-decorations.js'
import { columnReadServices } from './columns.js'
import { openExternalLink } from '../external-links.js'

class TabsWidget extends WidgetType {
  constructor(text, readOnly) {
    super()
    this.text = text
    this.readOnly = readOnly
  }
  eq(other) {
    return other.text === this.text && other.readOnly === this.readOnly
  }
  toDOM(view) {
    const element = document.createElement('div')
    element.className = 'cm-note-tabs'
    const root = createRoot(element)
    element.tabsRoot = root
    const edit = () => {
      const from = view.posAtDOM(element)
      const marker = /<!--\s*sloth:tab\s+(.+?)\s*-->/.exec(this.text)
      if (!marker) return
      const anchor =
        from + marker.index + marker[0].indexOf(marker[1], marker[0].indexOf(':tab') + 4)
      view.dispatch({
        selection: { anchor, head: anchor + marker[1].length },
        scrollIntoView: true,
      })
      view.focus()
    }
    const services = view.state.facet(columnReadServices)[0]
    root.render(
      <>
        <Markdown text={this.text} notes={view.state.facet(taskNotes)} {...services} />
        {!this.readOnly && (
          <button type="button" className="button quiet" onClick={edit}>
            {t('tabs.editBlock')}
          </button>
        )}
      </>,
    )
    element.addEventListener('click', (event) => {
      const href = event.target.closest('a')?.getAttribute('href')
      if (!href) return
      event.preventDefault()
      if (/^https?:|^mailto:|^tel:/i.test(href))
        openExternalLink(href).catch((error) => toast.error(String(error)))
    })
    return element
  }
  destroy(element) {
    queueMicrotask(() => element.tabsRoot.unmount())
  }
}

function compute(state, blocks) {
  const ranges = []
  for (const { from, to } of blocks) {
    if (!state.readOnly && state.selection.ranges.some(({ head }) => head > from && head < to))
      continue
    const text = state.sliceDoc(from, to)
    if (!text.includes('<!-- sloth:tab ')) continue
    ranges.push(
      Decoration.replace({ block: true, widget: new TabsWidget(text, state.readOnly) }).range(
        from,
        to,
      ),
    )
  }
  return { blocks, decorations: Decoration.set(ranges, true) }
}

function build(state) {
  const text = state.doc.toString()
  const blocks = []
  if (text.includes('<!-- sloth:tabs -->')) {
    // Closing markers are encountered from the innermost block out.
    for (const block of tabBlocks(text)) {
      while (blocks.at(-1)?.from > block.from) blocks.pop()
      blocks.push(block)
    }
  }
  return compute(state, blocks)
}

export const noteTabsField = StateField.define({
  create: build,
  update(value, tr) {
    if (tr.docChanged) return build(tr.state)
    if (value.blocks.length && (tr.selection || tr.startState.readOnly !== tr.state.readOnly))
      return compute(tr.state, value.blocks)
    return value
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
})
