import { test } from 'node:test'
import assert from 'node:assert/strict'
import { taskSettings } from './tasks.js'
import {
  addBoardColumn,
  applyTaskStatusChange,
  boardColumns,
  columnStatus,
  hasTasks,
  emptyDoneHeadings,
  isTaskNote,
  makeTaskNote,
  materializeBoardColumns,
  moveCardToColumn,
  moveTasksToSection,
  renameBoardColumn,
  reorderBoardColumns,
  saveCard,
  sectionTitles,
  taskSummary,
} from './task-note.js'

const NOTE = [
  '# Projeto',
  '',
  '## Fazer',
  '- [ ] Tela',
  '    - [ ] Botão',
  '- [ ] API',
  '',
  '## Revisão',
  '',
  '## Feito',
  '- [x] Login',
  '',
  '## Arquivo',
  '- [x] Velha',
  '',
].join('\n')

test('isTaskNote keeps backwards compatibility with legacy tipo: tarefas', () => {
  assert.equal(isTaskNote(`---\ntipo: tarefas\n---\n${NOTE}`), true)
  assert.equal(isTaskNote('---\ntype: Tasks\n---\n# T\n'), true)
  assert.equal(isTaskNote('---\ntipo: reunião\n---\n# T\n'), false)
  assert.equal(isTaskNote('# T\n\n## Fazer\n'), false)
})

test('hasTasks detects tasks outside code blocks and archive', () => {
  assert.equal(hasTasks(NOTE), true)
  assert.equal(hasTasks('# Nota\n\nTexto\n'), false)
  assert.equal(hasTasks('# Nota\n\n```md\n- [ ] Exemplo\n```\n'), false)
  assert.equal(hasTasks('# Nota\n\n## Arquivo\n\n- [x] Velha\n'), false)
})

test('known column names stand for a status, ignoring case and accents', () => {
  assert.equal(columnStatus('Fazer'), 'todo')
  assert.equal(columnStatus('A FAZER'), 'todo')
  assert.equal(columnStatus('Em andamento'), 'doing')
  assert.equal(columnStatus('Aguardando'), 'waiting')
  assert.equal(columnStatus('Concluídas'), 'done')
  assert.equal(columnStatus('Concluído'), 'done')
  assert.equal(columnStatus('Revisão'), null)
})

test('columns are the H2 sections when present, or virtual status columns when flat', () => {
  assert.deepEqual(
    boardColumns(NOTE).map((column) => [
      column.title,
      column.status,
      column.virtual,
      column.cards.map((c) => c.text),
    ]),
    [
      ['Fazer', 'todo', false, ['Tela', 'API']],
      ['Revisão', null, false, []],
      ['Feito', 'done', false, ['Login']],
    ],
  )

  const flat = '# Lista\n\n- [ ] Comprar café\n- [/] Escrever texto\n- [x] Enviar e-mail\n'
  assert.deepEqual(
    boardColumns(flat).map((column) => [
      column.title,
      column.status,
      column.virtual,
      column.cards.map((c) => c.text),
    ]),
    [
      ['Fazer', 'todo', true, ['Comprar café']],
      ['Fazendo', 'doing', true, ['Escrever texto']],
      ['Esperando', 'waiting', true, []],
      ['Concluído', 'done', true, ['Enviar e-mail']],
    ],
  )
})

test('moving to a known column moves the block and sets the status', () => {
  const saved = taskSettings.dates
  taskSettings.dates = false
  try {
    const tela = boardColumns(NOTE)[0].cards[0]
    const done = moveCardToColumn(NOTE, tela.mark, 'Feito')
    assert.match(done, /## Feito\n- \[x\] Login\n- \[x\] Tela\n {4}- \[ \] Botão\n/)
    assert.doesNotMatch(done.split('## Feito')[0], /Tela/)
    // A column of one's own keeps the box as it is.
    const login = boardColumns(NOTE)[2].cards[0]
    const review = moveCardToColumn(NOTE, login.mark, 'Revisão')
    assert.match(review, /## Revisão\n\n- \[x\] Login\n/)
    // Before another card of the column.
    const api = boardColumns(NOTE)[0].cards[1]
    const first = moveCardToColumn(NOTE, api.mark, 'Fazer', tela.mark)
    assert.match(first, /## Fazer\n- \[ \] API\n- \[ \] Tela\n/)
    // With the completion date, the marks after the card shift; dropping before one still works.
    taskSettings.dates = true
    const dated = moveCardToColumn(NOTE, tela.mark, 'Feito', login.mark)
    assert.match(
      dated,
      /## Feito\n- \[x\] Tela ✅ \d{4}-\d{2}-\d{2}\n {4}- \[ \] Botão\n- \[x\] Login\n/,
    )
  } finally {
    taskSettings.dates = saved
  }
})

test('materializeBoardColumns creates H2 sections without tipo: tarefas and distributes loose tasks', () => {
  const flat = '# Projeto\n\nTexto\n\n- [ ] Um\n    - [ ] Sub\n- [/] Dois\n- [x] Três\n'
  const result = materializeBoardColumns(flat)
  assert.doesNotMatch(result, /tipo: tarefas/)
  assert.match(
    result,
    /# Projeto\n\nTexto\n\n## Fazer\n\n- \[ \] Um\n {4}- \[ \] Sub\n\n## Fazendo\n\n- \[\/\] Dois\n\n## Esperando\n\n## Concluído\n\n- \[x\] Três\n/,
  )
  // Existing H2 sections are left untouched.
  assert.equal(materializeBoardColumns(NOTE), NOTE)
  assert.equal(makeTaskNote(NOTE), NOTE)
})

test('selected tasks move to another section and update status without needing tipo: tarefas', () => {
  const saved = taskSettings.dates
  taskSettings.dates = false
  try {
    assert.deepEqual(sectionTitles(NOTE), ['Fazer', 'Revisão', 'Feito'])
    // Line 4 is the subtask of "Tela", so the selection takes "Tela" whole, then "API".
    const { body, count } = moveTasksToSection(NOTE, 4, 5, 'Feito')
    assert.equal(count, 2)
    assert.match(body, /## Fazer\n\n## Revisão/)
    assert.match(body, /## Feito\n- \[x\] Login\n- \[x\] Tela\n {4}- \[ \] Botão\n- \[x\] API\n/)
    assert.equal(moveTasksToSection(NOTE, 0, 0, 'Feito').count, 0)
  } finally {
    taskSettings.dates = saved
  }
})

test('applyTaskStatusChange moves completed tasks with subtasks to done section and restores on reopen', () => {
  const saved = taskSettings.dates
  taskSettings.dates = false
  try {
    // Completing moves to existing ## Feito with subtasks.
    const tela = boardColumns(NOTE)[0].cards[0]
    const completed = applyTaskStatusChange(NOTE, tela.mark, 'done', { moveCompleted: true })
    assert.equal(completed.moved, true)
    assert.equal(completed.targetSection, 'Feito')
    assert.match(completed.body, /## Feito\n- \[x\] Login\n- \[x\] Tela\n {4}- \[ \] Botão\n/)
    assert.doesNotMatch(completed.body.split('## Feito')[0], /Tela/)

    // Reopening from ## Feito moves back to ## Fazer.
    const movedTela = boardColumns(completed.body)[2].cards[1]
    const reopened = applyTaskStatusChange(completed.body, movedTela.mark, 'todo', {
      moveCompleted: true,
    })
    assert.equal(reopened.moved, true)
    assert.equal(reopened.targetSection, 'Fazer')
    assert.match(reopened.body, /## Fazer\n- \[ \] API\n- \[ \] Tela\n {4}- \[ \] Botão\n/)

    // When moveCompleted is false, completing updates status in place without moving.
    const stay = applyTaskStatusChange(NOTE, tela.mark, 'done', { moveCompleted: false })
    assert.equal(stay.moved, false)
    assert.match(stay.body, /## Fazer\n- \[x\] Tela\n {4}- \[ \] Botão\n/)

    // When note has no done section, creates ## Concluído before ## Arquivo.
    const flat = '# Lista\n\n- [ ] Um\n- [ ] Dois\n\n## Arquivo\n\n- [x] Velha\n'
    const firstCard = boardColumns(flat)[0].cards[0]
    const created = applyTaskStatusChange(flat, firstCard.mark, 'done', { moveCompleted: true })
    assert.equal(created.moved, true)
    assert.equal(created.targetSection, 'Concluído')
    assert.match(
      created.body,
      /# Lista\n\n- \[ \] Dois\n\n## Concluído\n\n- \[x\] Um\n\n## Arquivo\n\n- \[x\] Velha\n/,
    )

    // Subtasks only change their own status and never move the parent.
    const subMark = tela.children[0].mark
    const subChanged = applyTaskStatusChange(NOTE, subMark, 'done', { moveCompleted: true })
    assert.equal(subChanged.moved, false)
    assert.match(subChanged.body, /## Fazer\n- \[ \] Tela\n {4}- \[x\] Botão\n/)
  } finally {
    taskSettings.dates = saved
  }
})

test('applyTaskStatusChange syncs non-done statuses to matching H2 sections', () => {
  const withDoing = '# P\n\n## Fazer\n\n- [ ] A\n\n## Fazendo\n\n## Esperando\n\n## Concluído\n'
  const cardA = boardColumns(withDoing)[0].cards[0]
  const res = applyTaskStatusChange(withDoing, cardA.mark, 'doing', { moveCompleted: true })
  assert.equal(res.moved, true)
  assert.equal(res.targetSection, 'Fazendo')
  assert.match(res.body, /## Fazendo\n\n- \[\/\] A\n/)
})

test('taskSummary works for any note with tasks and returns null for notes without tasks', () => {
  const dated = `---\ncriada: 2026-11-02\n---\n${NOTE}`
  const summary = taskSummary(dated, 0)
  assert.equal(summary.created.getDate(), 2)
  assert.equal(summary.modified.getTime(), 0)
  assert.deepEqual(summary.columns, [
    { title: 'Fazer', count: 2 },
    { title: 'Revisão', count: 0 },
    { title: 'Feito', count: 1 },
  ])
  assert.equal(taskSummary(NOTE).created, null)
  assert.equal(taskSummary('# Nota\n\nSó texto\n'), null)
  const flatSummary = taskSummary('# Lista\n\n- [ ] Um\n- [x] Dois\n', 0)
  assert.deepEqual(flatSummary.columns, [
    { title: 'Fazer', count: 1 },
    { title: 'Concluído', count: 1 },
  ])
})

test('addBoardColumn, renameBoardColumn and reorderBoardColumns edit H2 sections safely', () => {
  const added = addBoardColumn(NOTE, 'Revisão final')
  assert.match(added, /## Feito\n- \[x\] Login\n\n## Revisão final\n\n## Arquivo\n/)
  assert.equal(addBoardColumn(NOTE, 'Fazer'), NOTE)
  assert.equal(addBoardColumn(NOTE, 'Arquivo'), NOTE)

  const renamed = renameBoardColumn(NOTE, 'Revisão', 'QA')
  assert.match(renamed, /## QA\n\n## Feito/)
  assert.equal(renameBoardColumn(NOTE, 'Revisão', 'Fazer'), NOTE)

  const reordered = reorderBoardColumns(NOTE, 'Feito', 'Fazer')
  assert.deepEqual(sectionTitles(reordered), ['Feito', 'Fazer', 'Revisão'])
  assert.match(reordered, /## Feito\n- \[x\] Login\n\n## Fazer\n- \[ \] Tela/)
  assert.match(reordered, /## Arquivo\n- \[x\] Velha\n$/)
})

test('loose tasks keep their status lanes and materialize only the destination before Done', () => {
  const text = '# P\n\n- [ ] A\n    - [ ] B\n- [/] C\n\n## Concluído\n- [x] D\n'
  const [todo, doing] = boardColumns(text)
  assert.equal(todo.title, 'Fazer')
  const next = moveCardToColumn(text, todo.cards[0].mark, doing.title, doing.cards[0].mark, {
    virtual: true,
  })
  assert.equal(
    next,
    '# P\n\n## Fazendo\n\n- [/] A\n    - [ ] B\n- [/] C\n\n## Concluído\n- [x] D\n',
  )
  const back = moveCardToColumn(next, boardColumns(next)[1].cards[0].mark, 'Fazer', null, {
    virtual: true,
  })
  assert.match(back, /A\n {4}- \[ \] B\n\n## Fazendo/)
})
test('empty completed headings respect prose, nested sections and fenced blocks', () => {
  const text = '# A\n## Done\n\n## B\n~~~\n## Done\n~~~\n## Concluído\ntexto\n## Feito\n### Sub'
  assert.deepEqual([...emptyDoneHeadings(text)], [1])
})

test('reopening a completed task never assigns it to Doing as a fallback', () => {
  const text = '# P\n\n## Fazendo\n\n- [/] B\n\n## Concluído\n\n- [x] A\n'
  const result = applyTaskStatusChange(text, text.indexOf('[x]') + 1, 'todo')
  assert.match(result.body, /^# P\n\n- \[ \] A\n\n## Fazendo/)
  assert.equal(result.targetSection, null)
})

test('saveCard grava texto, situação e subtarefas juntos, mesmo se a nota mudou antes', () => {
  const body = '# Casa\n\n- [ ] A\n    - [ ] A1\n    - [ ] A2\n- [ ] B\n'
  const card = boardColumns(body).flatMap((column) => column.cards)[0]
  const changes = {
    text: 'A nova',
    status: 'doing',
    children: { [card.children[0].mark]: 'done', [card.children[1].mark]: 'canceled' },
  }
  const expected = '- [/] A nova\n    - [x] A1\n    - [-] A2\n- [ ] B\n'
  const options = { dates: false }
  assert.equal(saveCard(body, card, changes, options).body, `# Casa\n\n${expected}`)
  // Lines added above by another device: the card is found again by its content.
  const moved = body.replace('- [ ] A\n', 'Texto novo\n\n- [ ] A\n')
  assert.equal(saveCard(moved, card, changes, options).body, `# Casa\n\nTexto novo\n\n${expected}`)
})

test('saveCard não altera outro cartão quando o original mudou ou sumiu', () => {
  const body = '- [ ] A\n- [ ] B\n'
  const card = boardColumns(body).flatMap((column) => column.cards)[0]
  assert.equal(saveCard('- [ ] Z\n- [ ] B\n', card, { text: 'C', status: 'done' }), null)
  assert.equal(saveCard(body, card, { text: 'A', status: 'todo' }).body, body)
})
