import test from 'node:test'
import assert from 'node:assert/strict'
import { openReminders, pendingReminders, REMINDER_WINDOW } from './task-reminders.js'
import { applyWidgetToggles } from './mobile/widget-tasks.js'
import {
  isTaskDue,
  stripTaskDates,
  taskDateLabel,
  taskDates,
  taskDueState,
  taskStampText,
  withTaskDate,
} from './task-dates.js'
import { quickReminders } from './editor/task-date-picker.js'
import { parseTime } from './editor/time-picker.js'

const at = (text) => new Date(text).getTime()

test('a time stays with its date and out of the visible text', () => {
  const line = '- [ ] Pagar ⏰ 2026-12-22 09:00 🕒 14:30 📅 2026-12-23 #casa'
  assert.deepEqual(
    taskDates(line).map(({ kind, value }) => [kind, value]),
    [
      ['reminder', '2026-12-22 09:00'],
      ['due', '2026-12-23 14:30'],
    ],
  )
  assert.equal(stripTaskDates(line), '- [ ] Pagar #casa')
  // Neither an impossible time nor a clock in the sentence is part of a date.
  assert.equal(taskDates('A 🕒 25:00 📅 2026-12-23')[0].time, undefined)
  assert.equal(taskDates('A às 14:30 📅 2026-12-23')[0].time, undefined)
  assert.deepEqual(taskDates('A ⏰ 2026-12-23'), [])
})

test('withTaskDate writes, changes and removes times and reminders', () => {
  const due = withTaskDate('Pagar', 'due', '2026-12-23 14:30')
  assert.equal(due, 'Pagar 🕒 14:30 📅 2026-12-23')
  assert.equal(withTaskDate(due, 'due', '2026-12-24 08:00'), 'Pagar 🕒 08:00 📅 2026-12-24')
  assert.equal(withTaskDate(due, 'due', '2026-12-24'), 'Pagar 📅 2026-12-24')
  assert.equal(withTaskDate(due, 'due', null), 'Pagar')
  // Dates with a time stay before the plain ones, which Obsidian Tasks reads from the end.
  assert.equal(
    withTaskDate('Pagar ⏳ 2026-12-20 📅 2026-12-23', 'due', '2026-12-23 14:30'),
    'Pagar 🕒 14:30 📅 2026-12-23 ⏳ 2026-12-20',
  )
  assert.equal(
    withTaskDate('Pagar 📅 2026-12-23', 'reminder', '2026-12-22 09:00'),
    'Pagar ⏰ 2026-12-22 09:00 📅 2026-12-23',
  )
  assert.equal(
    withTaskDate('Pagar ⏰ 2026-12-22 09:00 📅 2026-12-23', 'reminder', null),
    'Pagar 📅 2026-12-23',
  )
})

test('a due time makes the task overdue on the same day', () => {
  const [stamp] = taskDates('A 🕒 14:30 📅 2026-12-22')
  const before = new Date('2026-12-22T14:00')
  const after = new Date('2026-12-22T15:00')
  assert.equal(taskStampText(stamp, before, 'pt-BR'), 'vence hoje às 14:30')
  assert.equal(taskStampText(stamp, after, 'pt-BR'), 'venceu hoje às 14:30')
  assert.equal(taskDueState(stamp.value, before), 'today')
  assert.equal(taskDueState(stamp.value, after), 'overdue')
  assert.equal(isTaskDue({ text: 'A 🕒 14:30 📅 2026-12-22', status: 'todo' }, before), true)
  assert.equal(taskDateLabel(stamp), 'Concluir até 22/12/2026 às 14:30')
})

test('parseTime accepts the usual ways to write a time', () => {
  for (const [typed, time] of [
    ['9', '09:00'],
    ['930', '09:30'],
    ['1430', '14:30'],
    ['9h30', '09:30'],
    ['14h', '14:00'],
    ['00:05', '00:05'],
    ['24:00', null],
    ['12:60', null],
    ['x', null],
  ])
    assert.equal(parseTime(typed), time, typed)
})

test('quickReminders offers times before the task and never one that is over', () => {
  const now = new Date('2026-12-22T12:00')
  assert.deepEqual(
    quickReminders('🕒 12:30 📅 2026-12-22', now).map(({ id, value }) => [id, value]),
    [
      ['onTime', '2026-12-22 12:30'],
      ['tenBefore', '2026-12-22 12:20'],
      ['inOneHour', '2026-12-22 13:00'],
      ['tomorrow', '2026-12-23 09:00'],
      ['nextWeek', '2026-12-28 09:00'],
    ],
  )
})

const note = (body, more) => ({ id: 'n', name: 'Casa.md', body, ...more })

test('openReminders lists only open tasks, from the earliest', () => {
  const body =
    '# Casa\n- [ ] B ⏰ 2026-12-22 18:00\n- [/] **A** ⏰ 2026-12-22 10:00\n- [x] C ⏰ 2026-12-22 09:00\n- [-] D ⏰ 2026-12-22 09:00\n```\n- [ ] E ⏰ 2026-12-22 09:00\n```\n\n## Arquivo\n- [ ] F ⏰ 2026-12-22 09:00\n'
  const found = openReminders([note(body), note(body, { id: 'z', completedAt: 1 })])
  assert.deepEqual(
    found.map(({ title, line, noteTitle }) => [title, line, noteTitle]),
    [
      ['A', 3, 'Casa'],
      ['B', 2, 'Casa'],
    ],
  )
  assert.equal(found[0].at, at('2026-12-22T10:00'))
})

test('pendingReminders shows each reminder once, brings back the snoozed and drops the old', () => {
  const [reminder] = openReminders([note('- [ ] A ⏰ 2026-12-22 10:00')])
  const early = pendingReminders([reminder], {}, at('2026-12-22T09:00'))
  assert.deepEqual([early.due, early.next], [[], reminder.at])
  const first = pendingReminders([reminder], {}, at('2026-12-22T10:00'))
  assert.equal(first.due.length, 1)
  assert.equal(pendingReminders([reminder], first.state, at('2026-12-22T10:05')).due.length, 0)
  const snoozed = { ...first.state, snoozed: { [reminder.key]: at('2026-12-22T10:10') } }
  assert.equal(
    pendingReminders([reminder], snoozed, at('2026-12-22T10:05')).next,
    at('2026-12-22T10:10'),
  )
  const again = pendingReminders([reminder], snoozed, at('2026-12-22T10:10'))
  assert.equal(again.due.length, 1)
  assert.equal(pendingReminders([reminder], again.state, at('2026-12-22T10:11')).due.length, 0)
  assert.equal(pendingReminders([reminder], {}, reminder.at + REMINDER_WINDOW + 1).due.length, 0)
})

test('"Concluir" in a notification never closes another task that took the line', () => {
  const doc = { trash: [], groups: [], notes: [note('# Casa\n- [ ] Outra\n')] }
  const toggle = { id: 't', noteId: 'n', line: 2, text: 'A', targetStatus: 'done' }
  const result = applyWidgetToggles(doc, [{ ...toggle, exact: true }])
  assert.deepEqual([result.changedCount, result.ackIds], [0, ['t']])
  assert.equal(applyWidgetToggles(doc, [toggle]).changedCount, 1)
})
