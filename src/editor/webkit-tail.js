import { StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'

// WebKitGTK 2.52 crashes or hangs when the caret lands near the end of a contenteditable
// containing multi-byte UTF-8 characters after non-editable widgets (cm-widgetBuffer,
// checkboxes, fold buttons, etc.), because an internal offset exceeds the UTF-16
// text length. Editor widgets (placeholders, task summaries, dates, variables, etc.)
// can put multi-byte UTF-8 text inside the contenteditable even when the Markdown
// document itself is pure ASCII, so always keep an out-of-flow editable tail with
// enough ASCII spaces to keep the offset in bounds without changing layout or text.
class WebkitTailWidget extends WidgetType {
  constructor(pad) {
    super()
    this.pad = pad
  }
  eq(other) {
    return other.pad === this.pad
  }
  get estimatedHeight() {
    return 0
  }
  get editable() {
    return true
  }
  toDOM() {
    const node = document.createElement('div')
    node.className = 'cm-webkit-tail'
    node.setAttribute('aria-hidden', 'true')
    node.textContent = ' '.repeat(this.pad)
    return node
  }
  updateDOM(node) {
    const next = ' '.repeat(this.pad)
    if (node.textContent !== next) node.textContent = next
    return true
  }
  ignoreEvent() {
    return true
  }
}

export function extraUtf8Bytes(text) {
  let extra = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code >= 0x80) extra += code >= 0x800 ? 2 : 1
  }
  return extra
}

export function webkitTailPadding(text) {
  const extra = extraUtf8Bytes(text)
  return Math.ceil((extra + 128) / 64) * 64
}

function webkitTailRange(doc) {
  const pad = webkitTailPadding(doc.toString())
  return Decoration.set([
    Decoration.widget({
      widget: new WebkitTailWidget(pad),
      block: true,
      side: 10000,
    }).range(doc.length),
  ])
}

export const webkitTailGuard = StateField.define({
  create: (state) => webkitTailRange(state.doc),
  update: (value, transaction) =>
    transaction.docChanged ? webkitTailRange(transaction.state.doc) : value,
  provide: (field) => EditorView.decorations.from(field),
})
