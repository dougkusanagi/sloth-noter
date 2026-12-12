import test from 'node:test'
import assert from 'node:assert/strict'
import {
  captureSpace,
  restoreSpace,
  sectionsOf,
  blockLink,
  resolveBlock,
  ideas,
  changedLines,
  recallWords,
} from './desk.js'
import { newDocument, validateDocument } from './storage.js'
import { updateNoteBody } from './document-mutations.js'

const trip = {
  id: 'trip',
  name: 'Viagem.md',
  body: '# Viagem\n\n## Orçamento\n\nTrem e hotel\n\n### Etapas\n\nChegada',
  revision: 1,
}
const plan = { id: 'plan', name: 'Plano.md', body: '# Plano\n\n![[Viagem#Orçamento]]', revision: 2 }
const data = {
  ...newDocument(),
  notes: [trip, plan],
  openIds: ['trip', 'plan'],
  activeId: 'trip',
  pinnedIds: ['trip'],
}

test('a saved space is a view and cannot resurrect or overwrite a deleted document', () => {
  const space = captureSpace(data, 'Estudos', 'plan', true, 'visual')
  const edited = { ...plan, body: '# Plano\n\nNovo texto' }
  const restored = restoreSpace({ ...data, notes: [edited] }, space)
  assert.equal(restored.document.notes[0], edited)
  assert.equal(restored.document.activeId, 'plan')
  assert.deepEqual(restored.document.pinnedIds, [])
  assert.equal(restored.splitId, null)
  validateDocument(restored.document)
  assert.equal(restoreSpace({ ...data, notes: [] }, space), null)
  assert.equal(restoreSpace(data, { ...space, openIds: ['trip', 'trip'] }), null)
})
test('shared sections stop at a subheading, ignore code, follow renames and stay one level deep', () => {
  const link = blockLink(sectionsOf(trip)[1])
  assert.equal(link, '![[Viagem#Orçamento]]')
  assert.equal(resolveBlock(data.notes, link).content, 'Trem e hotel')
  const renamed = updateNoteBody(data, trip.id, trip.body.replace('Viagem', 'Caminho'))
  assert.equal(renamed.notes[1].body, '# Plano\n\n![[Caminho#Orçamento]]')
  assert.equal(resolveBlock(renamed.notes, '![[Caminho#Orçamento]]').content, 'Trem e hotel')
  const source = {
    ...trip,
    body: '# Viagem\n\n## Orçamento\n\n![[Viagem#Orçamento]]\n\n~~~\n## Orçamento\n~~~',
  }
  assert.match(resolveBlock([source], link).content, /Viagem/)
  assert.equal(
    resolveBlock([{ ...trip, body: trip.body + '\n\n## Orçamento\n\nDuas' }], link),
    null,
  )
  assert.equal(resolveBlock([], link), null)
  assert.equal(resolveBlock([trip], '[[Viagem#Orçamento]]'), undefined)
})
test('concepts rank literal matches first, recall highlights only matching words', () => {
  const other = { ...plan, body: '# Dinheiro' }
  assert.deepEqual(
    ideas([trip, other], 'dinheiro').map((r) => r.note.id),
    ['plan', 'trip'],
  )
  assert.equal(ideas([trip], 'money')[0].line, '## Orçamento')
  assert.deepEqual(recallWords('A câmera vale 150 reais', 'camera 150'), [
    { label: 'câmera', found: true },
    { label: 'vale', found: false },
    { label: '150', found: true },
    { label: 'reais', found: false },
  ])
})
test('timeline trims common lines and handles an insertion', () => {
  assert.deepEqual(changedLines('A\nC', 'A\nB\nC'), { start: 2, before: '', after: 'B' })
  assert.deepEqual(changedLines('A\nB\nC', 'A\nD\nC'), { start: 2, before: 'B', after: 'D' })
})
