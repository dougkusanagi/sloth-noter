import { displayName } from './note-title.js'
import { noteTasks } from './tasks.js'
import { stripTaskDates, taskDates, valueDate } from './task-dates.js'

/** A reminder missed for longer than this is not shown any more; its chip stays in the task. */
export const REMINDER_WINDOW = 7 * 24 * 60 * 60 * 1000
export const SNOOZE = 10 * 60 * 1000

/** Inline Markdown and dates reduced to the text a notification can show. */
const plainTask = (text) =>
  stripTaskDates(text)
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => label ?? target)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, '$2')
    .trim()

const cache = new WeakMap()

function noteReminders(note) {
  if (!note.body?.includes('⏰')) return []
  if (cache.has(note)) return cache.get(note)
  const found = noteTasks(note.body).flatMap((task) => {
    if (task.archived || task.status === 'done' || task.status === 'canceled') return []
    return taskDates(task.text)
      .filter((stamp) => stamp.kind === 'reminder')
      .map((stamp) => ({
        key: `${note.id}|${stamp.value}|${plainTask(task.text)}`,
        noteId: note.id,
        noteTitle: displayName(note.name || note.body.split('\n')[0]),
        line: task.line,
        offset: task.offset,
        text: task.text,
        title: plainTask(task.text),
        at: valueDate(stamp.value).getTime(),
      }))
  })
  cache.set(note, found)
  return found
}

/** Reminders (`⏰`) of the open tasks of every note, from the earliest. */
export function openReminders(notes) {
  return notes
    .filter((note) => !note.completedAt)
    .flatMap(noteReminders)
    .sort((a, b) => a.at - b.at)
}

/**
 * What to show now and when to look again. `seen` maps a reminder's key to when it was shown
 * and `snoozed` to when it must come back; both are returned without the entries nobody needs.
 */
export function pendingReminders(reminders, { seen = {}, snoozed = {} }, now) {
  const due = []
  let next = Infinity
  for (const reminder of reminders) {
    const at = snoozed[reminder.key] ?? reminder.at
    if (at > now) next = Math.min(next, at)
    else if (at > now - REMINDER_WINDOW && !(seen[reminder.key] >= at)) due.push(reminder)
  }
  const recent = (entries) =>
    Object.fromEntries(Object.entries(entries).filter(([, at]) => at > now - 2 * REMINDER_WINDOW))
  return {
    due,
    next,
    state: {
      seen: { ...recent(seen), ...Object.fromEntries(due.map(({ key }) => [key, now])) },
      snoozed: recent(snoozed),
    },
  }
}
