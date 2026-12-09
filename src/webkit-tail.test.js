import assert from 'node:assert/strict'
import test from 'node:test'
import { EditorState } from '@codemirror/state'
import { extraUtf8Bytes, webkitTailGuard, webkitTailPadding } from './editor/webkit-tail.js'

const tailRanges = (state) => {
  const ranges = []
  const iter = state.field(webkitTailGuard).iter()
  while (iter.value) {
    ranges.push({ from: iter.from, to: iter.to, widget: iter.value.spec.widget })
    iter.next()
  }
  return ranges
}

test('pure ASCII documents still keep a WebKit tail guard for multi-byte widgets', () => {
  const doc = '# Plain ASCII\n\n- [ ] Install fastsh on pc'
  assert.equal(extraUtf8Bytes(doc), 0)
  assert.ok(webkitTailPadding(doc) >= 128)
  const state = EditorState.create({
    doc,
    extensions: [webkitTailGuard],
  })
  const [range] = tailRanges(state)
  assert.equal(range.from, doc.length)
  assert.equal(range.to, doc.length)
  assert.equal(range.widget.editable, true)
  assert.ok(range.widget.pad >= 128)
})

test('multi-byte UTF-8 documents keep a trailing editable guard at the end', () => {
  const doc = '# Teste\n\nCobrança — ~€ 5,99/mês'
  assert.equal(extraUtf8Bytes(doc), 6)
  const state = EditorState.create({ doc, extensions: [webkitTailGuard] })
  const [range] = tailRanges(state)
  assert.equal(range.from, doc.length)
  assert.equal(range.to, doc.length)
  assert.equal(range.widget.editable, true)
  assert.ok(range.widget.pad >= extraUtf8Bytes(doc) + 128)
})

test('pasting multi-byte text moves and expands the guard to the new document end', () => {
  let state = EditorState.create({ doc: '# Teste\n\n', extensions: [webkitTailGuard] })
  const [initial] = tailRanges(state)
  assert.equal(initial.from, state.doc.length)
  assert.ok(initial.widget.pad >= 128)

  const pasted = 'Preço: ~€ 5,99 — cobrança mensal.\n'.repeat(40)
  state = state.update({ changes: { from: state.doc.length, insert: pasted } }).state
  const [range] = tailRanges(state)
  assert.equal(range.from, state.doc.length)
  assert.ok(range.widget.pad >= extraUtf8Bytes(state.doc.toString()) + 128)
})
