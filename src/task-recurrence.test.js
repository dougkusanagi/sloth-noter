import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildNextRecurringTaskLine,
  dueReminders,
  extractCompletionHistory,
  nextRecurrenceDate,
  parseTaskRecurrence,
  parseTaskReminder,
} from './task-recurrence.js'
import { applyTaskStatusChange, moveCardToColumn, moveTasksToSection } from './task-note.js'
import { toggleTask } from './tasks.js'

const localIso = (date = new Date()) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)

test('C4: parses recurrence, computes next occurrence, history, and due reminders', () => {
  assert.deepEqual(parseTaskRecurrence('- [ ] Pagar conta 🔁 mensal 📅 2026-11-26'), {
    interval: 1,
    unit: 'month',
  })
  assert.deepEqual(parseTaskRecurrence('- [ ] Revisar 🔁 every 3 days'), {
    interval: 3,
    unit: 'day',
  })
  assert.equal(nextRecurrenceDate('2026-11-26', { interval: 1, unit: 'week' }), '2026-12-03')

  const next = buildNextRecurringTaskLine(
    '- [x] Pagar conta 🔁 mensal 📅 2026-11-26 ✅ 2026-11-26',
    '2026-11-26',
  )
  assert.equal(next, '- [ ] Pagar conta 🔁 mensal 📅 2026-12-26')

  const history = extractCompletionHistory(
    '# Tarefas\n- [x] A ✅ 2026-11-20\n- [x] B ✅ 2026-11-26\n',
  )
  assert.equal(history.length, 2)
  assert.equal(history[0].date, '2026-11-26')

  assert.deepEqual(parseTaskReminder('- [ ] Ligar ⏰ 2026-11-26 14:30'), {
    date: '2026-11-26',
    time: '14:30',
    iso: '2026-11-26T14:30:00',
  })
  const reminders = dueReminders(
    [
      {
        id: 'n1',
        body: '# Hoje\n- [ ] Ligar ⏰ 2026-11-26 10:00\n- [ ] Futuro ⏰ 2026-11-26 18:00\n- [x] Feito ⏰ 2026-11-26 09:00\n',
      },
    ],
    '2026-11-26T13:00:00',
  )
  assert.equal(reminders.length, 1)
  assert.equal(reminders[0].noteId, 'n1')
})

test('next dates keep the month end, skip periods already over and accept every unit', () => {
  const month = { interval: 1, unit: 'month' }
  assert.equal(nextRecurrenceDate('2027-01-31', month), '2027-02-28')
  assert.equal(nextRecurrenceDate('2028-01-31', month), '2028-02-29')
  assert.equal(nextRecurrenceDate('2026-01-31', month, '2026-03-01'), '2026-03-31')
  assert.equal(
    nextRecurrenceDate('2026-12-01', { interval: 1, unit: 'day' }, '2026-12-21'),
    '2026-12-22',
  )
  assert.equal(
    nextRecurrenceDate('2026-12-07', { interval: 1, unit: 'week' }, '2026-12-23'),
    '2026-12-28',
  )
  assert.equal(nextRecurrenceDate('2028-02-29', { interval: 1, unit: 'year' }), '2029-02-28')
  assert.equal(nextRecurrenceDate('2026-99-99', month), null)
  assert.deepEqual(parseTaskRecurrence('- [ ] a 🔁 toda semana'), { interval: 1, unit: 'week' })
  assert.deepEqual(parseTaskRecurrence('- [ ] a 🔁 every month'), { interval: 1, unit: 'month' })
  assert.deepEqual(parseTaskRecurrence('- [ ] a 🔁 a cada 2 meses'), { interval: 2, unit: 'month' })
  assert.deepEqual(parseTaskRecurrence('- [ ] a 🔁 anual'), { interval: 1, unit: 'year' })
  assert.equal(parseTaskRecurrence('- [ ] a 🔁 sempre'), null)
})

test('the reminder, start and scheduled dates move with the due date', () => {
  assert.equal(
    buildNextRecurringTaskLine(
      '- [ ] Aluguel 🔁 mensal 🛫 2026-12-08 ⏰ 2026-12-09 09:00 📅 2026-12-10',
      '2026-12-10',
    ),
    '- [ ] Aluguel 🔁 mensal 🛫 2027-01-08 ⏰ 2027-01-09 09:00 📅 2027-01-10',
  )
  assert.equal(
    buildNextRecurringTaskLine('- [ ] Remédio 🔁 diária ⏰ 2026-12-21 08:00', '2026-12-21'),
    '- [ ] Remédio 🔁 diária ⏰ 2026-12-22 08:00',
  )
})

const date = new Date(2026, 11, 21, 12)
const markOf = (body, text) => body.indexOf('[', body.lastIndexOf('\n', body.indexOf(text)) + 1) + 1

test('completing a recurring task adds the next one with its subtasks, and reopening takes it back', () => {
  const body =
    '# Casa\n- [ ] Limpar 🔁 semanal 📅 2026-12-21\n    - [x] Cozinha ✅ 2026-12-20\n    - [ ] Sala\n- [ ] Outra\n'
  const done = applyTaskStatusChange(body, markOf(body, 'Limpar'), 'done', {
    moveCompleted: false,
    date,
  }).body
  assert.equal(
    done,
    '# Casa\n- [x] Limpar 🔁 semanal 📅 2026-12-21 ✅ 2026-12-21\n    - [x] Cozinha ✅ 2026-12-20\n    - [ ] Sala\n' +
      '- [ ] Limpar 🔁 semanal 📅 2026-12-28\n    - [ ] Cozinha\n    - [ ] Sala\n- [ ] Outra\n',
  )
  const back = applyTaskStatusChange(done, markOf(done, 'Limpar'), 'todo', {
    moveCompleted: false,
    date: new Date(2026, 11, 25),
  }).body
  assert.equal(back, body)
  // An occurrence the person already changed stays.
  const edited = done.replace('28\n', '28 combinar com Ana\n')
  assert.match(
    applyTaskStatusChange(edited, markOf(edited, 'Limpar'), 'todo', { moveCompleted: false }).body,
    /combinar com Ana/,
  )
})

test('a finished recurring task moves to its section and the next one starts over in "To do"', () => {
  const body =
    '# Rotina\n\n## Fazer\n\n- [ ] Ler\n\n## Fazendo\n\n- [/] Pagar 🔁 mensal 📅 2026-12-21\n\n## Concluído\n\n- [x] Antiga\n'
  const expected =
    '# Rotina\n\n## Fazer\n\n- [ ] Ler\n- [ ] Pagar 🔁 mensal 📅 2027-01-21\n\n## Fazendo\n\n## Concluído\n\n- [x] Antiga\n- [x] Pagar 🔁 mensal 📅 2026-12-21 ✅ '
  const mark = markOf(body, 'Pagar')
  const checked = applyTaskStatusChange(body, mark, 'done', { date })
  assert.equal(checked.moved, true)
  assert.equal(checked.body, expected + '2026-12-21\n')
  const before = markOf(body, 'Antiga')
  const today = localIso()
  const dropped = moveCardToColumn(body, mark, 'Concluído', before)
  assert.match(dropped, /## Fazer\n\n- \[ \] Ler\n- \[ \] Pagar 🔁 mensal 📅/)
  assert.ok(dropped.indexOf(`✅ ${today}`) < dropped.indexOf('Antiga'))
})

test('several recurring tasks sent to the done section each leave their next occurrence', () => {
  const body =
    '# Rotina\n\n## Fazer\n\n- [ ] Um 🔁 diária 📅 2099-01-01\n- [ ] Dois 🔁 semanal 📅 2099-01-01\n- [ ] Três\n\n## Concluído\n'
  const { body: next, count } = moveTasksToSection(body, 4, 7, 'Concluído')
  assert.equal(count, 3)
  assert.match(
    next,
    /## Fazer\n\n- \[ \] Um 🔁 diária 📅 2099-01-02\n- \[ \] Dois 🔁 semanal 📅 2099-01-08\n\n## Concluído\n\n- \[x\] Um .*\n- \[x\] Dois .*\n- \[x\] Três/,
  )
})

test('ordinary tasks and unknown rules change only their own line', () => {
  for (const line of ['- [ ] Comum 📅 2026-12-21', '- [ ] Livre 🔁 quando der'])
    assert.equal(toggleTask(line, 3).split('\n').length, 1)
  assert.equal(toggleTask('- [ ] Regar 🔁 a cada 2 dias', 3).split('\n').length, 2)
})
