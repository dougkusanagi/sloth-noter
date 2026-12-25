import { resolvedTasks } from './tasks.js'
import { dateValue, isoDate, setTaskDate, taskDates } from './task-dates.js'

/** How many days after today the agenda lists one by one. */
const UPCOMING_DAYS = 7

/** The dates that say when to work on a task: the due date and the day chosen to do it. */
const planned = (text) => taskDates(text).filter(({ kind }) => ['due', 'scheduled'].includes(kind))

/**
 * Open tasks of all notes by when they are: `overdue`, `today` and `upcoming` (the next days), each
 * a list of `{ note, task, value }` in time order. The earliest of the two dates counts. `later` and
 * `undated` are how many open tasks were left out. `keep(note, task)` filters the tasks.
 */
export function taskAgenda(notes, { now = new Date(), keep = () => true } = {}) {
  const today = isoDate(now)
  const limit = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + UPCOMING_DAYS))
  const agenda = { overdue: [], today: [], upcoming: [], later: 0, undated: 0 }
  for (const note of notes)
    for (const task of resolvedTasks(note.body, notes)) {
      if (task.done || task.status === 'canceled' || !keep(note, task)) continue
      const value = planned(task.text)
        .map((stamp) => stamp.value)
        .sort()[0]
      const iso = value?.slice(0, 10)
      if (!value) agenda.undated++
      else if (iso > limit) agenda.later++
      else
        agenda[iso < today ? 'overdue' : iso === today ? 'today' : 'upcoming'].push({
          note,
          task,
          value,
        })
    }
  // On the same day, the tasks with a time come first. Equal ones keep the order of the notes.
  const order = (value) => (value.includes(' ') ? value : `${value} 99`)
  for (const list of [agenda.overdue, agenda.today, agenda.upcoming])
    list.sort((a, b) => (order(a.value) < order(b.value) ? -1 : order(a.value) > order(b.value)))
  return agenda
}

/** Moves the past dates of the tasks at `marks` to today, keeping their times. */
export function rescheduleTasks(body, marks, now = new Date()) {
  const today = isoDate(now)
  // From the last to the first, so the earlier positions stay valid.
  return [...marks]
    .sort((a, b) => b - a)
    .reduce((text, mark) => {
      const end = text.indexOf('\n', mark)
      return planned(text.slice(mark + 2, end < 0 ? undefined : end).trimEnd())
        .filter(({ iso }) => iso < today)
        .reduce(
          (next, { kind, time }) => setTaskDate(next, mark, kind, dateValue(today, time)),
          text,
        )
    }, body)
}
