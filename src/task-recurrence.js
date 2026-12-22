const RECURRENCE_RE =
  /🔁\s*(?:(di[aá]ria|daily|semanal|weekly|mensal|monthly|anual|yearly)|(?:a cada|every|tod[oa])\s+(?:(\d+)\s+)?(dias?|days?|semanas?|weeks?|m[eê]s(?:es)?|months?|anos?|years?)(?!\p{L}))/iu
const REMINDER_RE = /⏰\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/
// Dates that move together with the task: due, scheduled, start and reminder.
const MOVING_DATE_RE = /([📅⏳🛫⏰]\s*)(\d{4}-\d{2}-\d{2})/gu
const LIST_ITEM_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)[^\]](?=\])/
const CLOSED_STAMP_RE = /\s*[✅❌]\s*\d{4}-\d{2}-\d{2}/gu
const DAY = 24 * 60 * 60 * 1000
const DUE_RE = /📅\s*(\d{4}-\d{2}-\d{2})/
const DONE_DATE_RE = /✅\s*(\d{4}-\d{2}-\d{2})/

/** Parses a portable recurrence rule (`🔁 diária`, `🔁 weekly`, `🔁 every 3 days`, etc.). */
export function parseTaskRecurrence(line) {
  const match = RECURRENCE_RE.exec(String(line ?? ''))
  if (!match) return null
  if (match[1]) {
    const word = match[1].toLowerCase()
    if (word.startsWith('di') || word === 'daily') return { interval: 1, unit: 'day' }
    if (word.startsWith('sem') || word === 'weekly') return { interval: 1, unit: 'week' }
    if (word === 'anual' || word === 'yearly') return { interval: 1, unit: 'year' }
    return { interval: 1, unit: 'month' }
  }
  const interval = Math.max(1, Number.parseInt(match[2], 10) || 1)
  const rawUnit = match[3].toLowerCase()
  const unit =
    rawUnit.startsWith('dia') || rawUnit.startsWith('day')
      ? 'day'
      : rawUnit.startsWith('sem') || rawUnit.startsWith('week')
        ? 'week'
        : rawUnit.startsWith('ano') || rawUnit.startsWith('year')
          ? 'year'
          : 'month'
  return { interval, unit }
}

/** Parses an inline local reminder (`⏰ YYYY-MM-DD HH:MM`). */
export function parseTaskReminder(line) {
  const match = REMINDER_RE.exec(String(line ?? ''))
  if (!match) return null
  const [, date, time] = match
  return { date, time, iso: `${date}T${time}:00` }
}

const utc = (iso) => Date.parse(`${iso}T00:00:00Z`)
const isoOf = (time) => new Date(time).toISOString().slice(0, 10)

/**
 * Computes the next ISO date (`YYYY-MM-DD`) for a recurrence rule. With `after`, periods
 * already over are skipped: the result is the first one later than that day.
 */
export function nextRecurrenceDate(isoDate, rule, after = null) {
  if (!rule || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate ?? ''))) return null
  const start = utc(isoDate)
  if (Number.isNaN(start)) return null
  const limit = after ? utc(after) : -Infinity
  if (rule.unit === 'day' || rule.unit === 'week') {
    const step = rule.interval * (rule.unit === 'week' ? 7 : 1) * DAY
    const steps = Math.max(1, Math.floor((limit - start) / step) + 1)
    return isoOf(start + steps * step)
  }
  const months = rule.interval * (rule.unit === 'year' ? 12 : 1)
  const [y, m, d] = isoDate.split('-').map(Number)
  const from = new Date(start)
  const until = new Date(Math.max(limit, start))
  const elapsed =
    (until.getUTCFullYear() - from.getUTCFullYear()) * 12 + until.getUTCMonth() - from.getUTCMonth()
  for (let steps = Math.max(1, Math.floor(elapsed / months)); ; steps++) {
    // A month without that day ends earlier: January 31 → February 28, never March 3.
    const month = m - 1 + steps * months
    const last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate()
    const next = Date.UTC(y, month, Math.min(d, last))
    if (next > limit) return isoOf(next)
  }
}

/** Builds the next open Markdown task line when a recurring task is completed. */
export function buildNextRecurringTaskLine(line, todayIso) {
  const rule = parseTaskRecurrence(line)
  if (!rule) return null
  const open = reopenLine(line)
  const baseDate = DUE_RE.exec(open)?.[1] ?? [...open.matchAll(MOVING_DATE_RE)][0]?.[2] ?? todayIso
  const nextDate = nextRecurrenceDate(baseDate, rule, todayIso)
  if (!nextDate) return null
  const shift = utc(nextDate) - utc(baseDate)
  let dated = false
  const next = open.replace(MOVING_DATE_RE, (stamp, mark, date) => {
    if (Number.isNaN(utc(date))) return stamp
    dated = true
    return mark + isoOf(utc(date) + shift)
  })
  return dated ? next : `${next.trimEnd()} 📅 ${nextDate}`
}

/** The task line with an empty box and without its closing date. */
const reopenLine = (line) => line.replace(LIST_ITEM_RE, '$1 ').replace(CLOSED_STAMP_RE, '')

const indentOf = (line) => /^\s*/.exec(line)[0].replace(/\t/g, '    ').length

/**
 * Prepares the text for a status change of the task whose box sits at `mark` (ADR 0062):
 * completing a recurring task adds the next occurrence, with its subtasks reopened, right
 * after it; reopening the task takes back an occurrence nobody touched. Returns the text,
 * how offsets moved and the first line of the added occurrence, or null.
 */
export function repeatTask(body, mark, status, todayIso) {
  const same = { body, map: (offset) => offset, added: null }
  const wasDone = /[xX]/.test(body[mark] ?? '')
  if ((status === 'done') === wasDone) return same
  const lines = body.split('\n')
  const first = body.slice(0, mark).split('\n').length - 1
  if (!lines[first].includes('🔁')) return same
  let last = first
  for (let at = first + 1; at < lines.length; at++) {
    if (!lines[at].trim()) continue
    if (indentOf(lines[at]) <= indentOf(lines[first])) break
    last = at
  }
  const closedOn = wasDone ? DONE_DATE_RE.exec(lines[first])?.[1] : null
  const line = buildNextRecurringTaskLine(lines[first], closedOn ?? todayIso)
  if (!line) return same
  const block = [
    line,
    ...lines
      .slice(first + 1, last + 1)
      .map((child) => (LIST_ITEM_RE.test(child) ? reopenLine(child) : child)),
  ]
  const found = lines.findIndex((_, at) => block.every((text, index) => lines[at + index] === text))
  const text = '\n' + block.join('\n')
  if (!wasDone) {
    if (found >= 0) return same
    const at = lines.slice(0, last + 1).join('\n').length
    return {
      body: body.slice(0, at) + text + body.slice(at),
      map: (offset) => (offset > at ? offset + text.length : offset),
      added: line,
    }
  }
  if (found < 1) return same
  const at = lines.slice(0, found).join('\n').length
  return {
    body: body.slice(0, at) + body.slice(at + text.length),
    map: (offset) => (offset > at ? offset - text.length : offset),
    added: null,
  }
}

/** Extracts chronological completion history (`✅ YYYY-MM-DD`) from a note body. */
export function extractCompletionHistory(body) {
  const entries = []
  const lines = String(body ?? '').split('\n')
  lines.forEach((line, index) => {
    const match = DONE_DATE_RE.exec(line)
    if (!match) return
    entries.push({
      line: index + 1,
      date: match[1],
      text: line.replace(/^\s*(?:[-*+]|\d+[.)])\s+\[[^\]]\]\s*/, '').trim(),
    })
  })
  return entries.sort((a, b) => b.date.localeCompare(a.date))
}

/** Finds open tasks whose local reminder (`⏰`) is due at or before `nowIso`. */
export function dueReminders(notes, nowIso) {
  const due = []
  for (const note of notes ?? []) {
    const lines = String(note?.body ?? '').split('\n')
    lines.forEach((line, index) => {
      if (!/^\s*(?:[-*+]|\d+[.)])\s+\[ \]/.test(line)) return
      const reminder = parseTaskReminder(line)
      if (!reminder || reminder.iso > nowIso) return
      due.push({
        noteId: note.id,
        line: index + 1,
        reminder,
        text: line.replace(/^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s*/, '').trim(),
      })
    })
  }
  return due
}
