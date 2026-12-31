import { test } from 'node:test'
import assert from 'node:assert/strict'
import { voicePlan, voiceNotes } from './voice.js'
function session(body = '# Dia\n\n- [ ] Anterior') {
  const note = { id: '1', name: 'Dia.md', body }
  const context = { note, notes: [note], selection: { from: body.length, to: body.length } }
  const run = (text) => voicePlan(text, context)
  function apply(text) {
    const action = run(text)
    assert.ok(action?.after)
    context.undo = action
    context.scope = action.scope ?? context.scope
    note.body = action.after
    return action.after
  }
  return { run, apply, context }
}
test('a spoken shopping list stays in scope and supports corrections and undo', () => {
  const { apply, run } = session()
  apply('Crie uma lista de compras com café, leite e pão.')
  const before = apply('Troque leite por leite sem lactose')
  assert.match(before, /leite sem lactose/)
  assert.match(apply('Marque o primeiro como comprado'), /\[x\] café/)
  assert.equal(run('Desfaça isso').after, before)
  assert.match(apply('Mova a segunda para amanhã'), /lactose ⏳/)
  assert.match(apply('Me lembre de ligar amanhã às 9'), /ligar ⏰ .* 09:00/)
  assert.match(apply('Coloque as concluídas no fim'), /café.*\n$/)
})
test('dictation never executes commands, including an unsafe request', () => {
  const { context, run } = session('uma\nduas')
  context.selection = { from: 0, to: 8 }
  assert.equal(run('Apague a nota'), null)
  assert.equal(run('Transforme a seleção em tarefas').after, '- [ ] uma\n- [ ] duas')
  context.dictate = true
  assert.equal(run('Apague a nota').after, 'Apague a nota')
})
test('another note must be unique and accessible and undo requires unchanged text', () => {
  const { context, run } = session()
  const note = { id: '2', name: 'Compras.md', body: '# Compras' }
  context.notes = voiceNotes([
    ...context.notes,
    note,
    { ...note, readOnly: true },
    { ...note, shared: true },
  ])
  const action = run('Adicione pilhas à lista de compras')
  assert.equal(action.id, '2')
  assert.match(action.after, /pilhas/)
  context.undo = action
  assert.equal(run('Desfazer'), null)
  context.notes.push({ ...note, id: '3' })
  assert.ok(run('Adicione pilhas à lista de compras').ambiguous)
})
test('reading and marking ignore archived or fenced items', () => {
  const { run } = session(
    '# Dia\n~~~\n- [ ] exemplo\n~~~\n- [ ] café\n- [ ] leite\n## Arquivo\n- [ ] antiga',
  )
  assert.equal(run('Leia a próxima tarefa').read, 'café')
  assert.equal(run('Concluí, próxima').next, 'leite')
})
