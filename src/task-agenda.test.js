import test from 'node:test'
import assert from 'node:assert/strict'
import { rescheduleTasks, taskAgenda } from './task-agenda.js'

const now = new Date(2026, 11, 24, 12, 0)
const texts = (list) => list.map(({ task }) => task.text.split(/\s*[📅⏳🕒]/u)[0])
const note = (id, ...lines) => ({ id, name: `${id}.md`, body: lines.join('\n') })

test('open tasks are grouped by the earliest of their dates, in time order', () => {
  const agenda = taskAgenda(
    [
      note(
        'a',
        '- [ ] Sem hora 📅 2026-12-24',
        '- [ ] De tarde 🕒 14:30 📅 2026-12-24',
        '- [ ] Vencida 📅 2026-12-20',
        '- [ ] Fazer hoje ⏳ 2026-12-24 📅 2026-12-30',
        '- [ ] Sem data',
      ),
      note(
        'b',
        '- [ ] De manhã 🕒 08:00 📅 2026-12-24',
        '- [ ] Sétimo dia 📅 2026-12-31',
        '- [ ] Amanhã ⏳ 2026-12-25',
        '- [ ] Mais tarde 📅 2027-01-01',
        '- [x] Feita 📅 2026-12-24 ✅ 2026-12-24',
        '- [-] Cancelada 📅 2026-12-20 ❌ 2026-12-21',
      ),
    ],
    { now },
  )
  assert.deepEqual(texts(agenda.overdue), ['Vencida'])
  assert.deepEqual(texts(agenda.today), ['De manhã', 'De tarde', 'Sem hora', 'Fazer hoje'])
  assert.deepEqual(texts(agenda.upcoming), ['Amanhã', 'Sétimo dia'])
  assert.equal(agenda.later, 1)
  assert.equal(agenda.undated, 1)
})

test('rescheduling moves only the past dates and keeps times and other tasks', () => {
  const body = [
    '- [ ] Um 🕒 09:00 📅 2026-12-20',
    '- [ ] Dois ⏳ 2026-12-22 📅 2026-12-28',
    '- [ ] Três 📅 2026-12-21',
    '',
  ].join('\r\n')
  const marks = [...body.matchAll(/\[ \]/g)].map(({ index }) => index + 1)
  assert.equal(
    rescheduleTasks(body, marks.slice(0, 2), now),
    [
      '- [ ] Um 🕒 09:00 📅 2026-12-24',
      '- [ ] Dois ⏳ 2026-12-24 📅 2026-12-28',
      '- [ ] Três 📅 2026-12-21',
      '',
    ].join('\r\n'),
  )
})
