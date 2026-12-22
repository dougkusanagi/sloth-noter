import { currentLanguage, t } from './i18n.js'

/**
 * Task date stamps following the Obsidian Tasks format (ADR 0004, ADR 0044):
 * `📅 YYYY-MM-DD` (due), `⏳ YYYY-MM-DD` (scheduled), `🛫 YYYY-MM-DD` (start),
 * `✅ YYYY-MM-DD` (done), `❌ YYYY-MM-DD` (canceled).
 */
const STAMP = /[ \t]+([✅❌])[ \t]+(\d{4})-(\d{2})-(\d{2})[ \t]*$/u
const ANY_STAMP = /(?:^|[ \t]+)([📅⏳🛫✅❌])[ \t]+(\d{4})-(\d{2})-(\d{2})(?=$|[ \t])/gu
const KINDS = { '📅': 'due', '⏳': 'scheduled', '🛫': 'start', '✅': 'done', '❌': 'canceled' }
const DAY = 24 * 60 * 60 * 1000

/** `2026-12-28` for a local date. */
export const isoDate = (date) =>
  [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

const CLOSED_BOX = /^\s*(?:[-*+]|\d+[.)])\s+\[[xX-]\]/

/**
 * All task date stamps in a line (`due`, `scheduled`, `start`, `done`, `canceled`). `closed`
 * marks the dates of a finished or canceled task: its due date is no longer urgent.
 */
export function taskDates(text) {
  const result = []
  const closed = CLOSED_BOX.test(text) || /[✅❌][ \t]+\d{4}-\d{2}-\d{2}/u.test(text)
  for (const match of text.matchAll(ANY_STAMP)) {
    const [, mark, year, month, day] = match
    result.push({
      index: match.index,
      length: match[0].length,
      mark,
      kind: KINDS[mark],
      iso: `${year}-${month}-${day}`,
      ...(closed && { closed }),
    })
  }
  return result
}

/**
 * Sets, replaces or (with `iso` null) removes one date of a task text. A new date goes to the
 * end of the text, before the closing date (`✅`/`❌`), which must stay last.
 */
export function withTaskDate(text, kind, iso) {
  const mark = Object.keys(KINDS).find((key) => KINDS[key] === kind)
  const stamps = taskDates(text).filter((stamp) => stamp.kind === kind)
  let result = text
  // From the last to the first, so the earlier positions stay valid. Repeated dates are merged.
  for (let i = stamps.length - 1; i >= 0; i--) {
    const { index, length } = stamps[i]
    const lead = /^[ \t]*/.exec(result.slice(index))[0]
    const value = iso && i === 0 ? `${lead}${mark} ${iso}` : ''
    result = result.slice(0, index) + value + result.slice(index + length)
  }
  if (stamps.length || !iso) return result
  const at = taskDate(result)?.index ?? result.trimEnd().length
  return `${result.slice(0, at)} ${mark} ${iso}${result.slice(at)}`
}

/** `withTaskDate` for the task of a note whose box sits at `mark`. */
export function setTaskDate(body, mark, kind, iso) {
  if (body[mark - 1] !== '[' || body[mark + 1] !== ']') return body
  const from = mark + 2
  const end = body.indexOf('\n', from)
  const to = end < 0 ? body.length : body[end - 1] === '\r' ? end - 1 : end
  return body.slice(0, from) + withTaskDate(body.slice(from, to), kind, iso) + body.slice(to)
}

/** Whether an open task (`{ text, status }`) is due today or earlier. */
export function isTaskDue({ text, status }, now = new Date()) {
  if (status === 'done' || status === 'canceled') return false
  return taskDates(text).some(
    ({ kind, iso }) => kind === 'due' && ['today', 'overdue'].includes(taskDueState(iso, now)),
  )
}

/** Removes all task date stamps from a task text for clean display. */
export function stripTaskDates(text) {
  return text
    .replace(ANY_STAMP, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Urgency state of a due date: `'overdue' | 'today' | 'soon' | 'future'`. */
export function taskDueState(iso, now = new Date()) {
  const [year, month, day] = iso.split('-').map(Number)
  const target = new Date(year, month - 1, day)
  if (target.getMonth() !== month - 1) return 'future'
  const days = Math.round((startOfDay(target) - startOfDay(now)) / DAY)
  if (days < 0) return 'overdue'
  if (days === 0) return 'today'
  if (days <= 2) return 'soon'
  return 'future'
}

/** `19/12`, with the year only when it is not the current one. */
function shortTaskDate(date, now, language) {
  return new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  }).format(date)
}

/**
 * Short visible text for a task date chip: what the date means and when it is ("vence amanhã",
 * "fazer hoje", "começa em 26/12"). Closing dates and closed tasks show the plain date.
 */
export function taskStampText(stamp, now = new Date(), language = currentLanguage()) {
  const [year, month, day] = stamp.iso.split('-').map(Number)
  const target = new Date(year, month - 1, day)
  const open = !stamp.closed && ['due', 'scheduled', 'start'].includes(stamp.kind)
  if (!open || target.getMonth() !== month - 1) return formatTaskDate(stamp.iso, language)
  const days = Math.round((startOfDay(target) - startOfDay(now)) / DAY)
  const date = shortTaskDate(target, now, language)
  if (stamp.kind === 'due') {
    if (days < 0) return t('task.overdue', { count: Math.abs(days) })
    if (days === 0) return t('task.dueToday')
    if (days === 1) return t('task.dueTomorrow')
    if (days <= 7) return t('task.dueIn', { count: days })
    return t('task.dueUntil', { date })
  }
  const near = { '-1': 'yesterday', 0: 'today', 1: 'tomorrow' }[days]
  const when = near ? t(`task.day.${near}`) : t('task.day.on', { date })
  const key = stamp.kind === 'start' && days < 0 ? 'started' : stamp.kind
  return t(`task.fromDay.${key}`, { day: when })
}

/** Only the day of a date, for a row that already says what it means: "hoje", "sáb, 19/12". */
export function taskDayText(iso, now = new Date(), language = currentLanguage()) {
  const [year, month, day] = iso.split('-').map(Number)
  const target = new Date(year, month - 1, day)
  if (target.getMonth() !== month - 1) return iso
  const days = Math.round((startOfDay(target) - startOfDay(now)) / DAY)
  const near = { '-1': 'yesterday', 0: 'today', 1: 'tomorrow' }[days]
  if (near) return t(`task.day.${near}`)
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'short' }).format(target)
  return `${weekday.replace('.', '')}, ${shortTaskDate(target, now, language)}`
}

/** Splits a task text into the text before the stamp and the stamp itself. */
export function taskDate(text) {
  const match = STAMP.exec(text)
  if (!match) return null
  const [, mark, year, month, day] = match
  return {
    index: match.index,
    length: match[0].length,
    kind: mark === '✅' ? 'done' : 'canceled',
    iso: `${year}-${month}-${day}`,
    text: text.slice(0, match.index),
  }
}

/** `2026-11-23` → `23/11/2026` in pt-BR, following the active language. */
export function formatTaskDate(iso, language = currentLanguage()) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (date.getMonth() !== month - 1) return iso
  return new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

/** Accessible text of the badge, e.g. "Concluída em 23/11/2026" or "Prazo: 23/11/2026". */
export function taskDateLabel(stamp) {
  const key =
    {
      done: 'task.doneOn',
      canceled: 'task.canceledOn',
      due: 'task.dueOn',
      scheduled: 'task.scheduledOn',
      start: 'task.startOn',
    }[stamp.kind] ?? 'task.dueOn'
  return t(key, {
    date: formatTaskDate(stamp.iso),
  })
}

const DONE_PREFIX = /^(?:conclu[íi]das?|feitas?|done|completed)$/i
const CANCELED_PREFIX = /^(?:canceladas?|canceled|cancelled)$/i
const pad = (value) => value.padStart(2, '0')

/**
 * Turns a date query into a regex over the stored ISO dates, so `23/11/2026`, `23/11`
 * and `concluída:23/11` find `✅ 2026-11-23`. Returns null for ordinary text.
 */
export function taskDateQuery(query) {
  let text = query.trim()
  let mark = ''
  const prefix = /^([\p{L}]+):\s*/u.exec(text)
  if (prefix) {
    if (DONE_PREFIX.test(prefix[1])) mark = '✅'
    else if (CANCELED_PREFIX.test(prefix[1])) mark = '❌'
    else return null
    text = text.slice(prefix[0].length)
  }
  let date
  const br = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(text)
  const iso = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(text)
  if (br) date = `${br[3] ?? String.raw`\d{4}`}-${pad(br[2])}-${pad(br[1])}`
  else if (mark && iso)
    date = [
      iso[1],
      iso[2] ? pad(iso[2]) : String.raw`\d{2}`,
      iso[3] ? pad(iso[3]) : String.raw`\d{2}`,
    ].join('-')
  else if (mark && !text) date = String.raw`\d{4}-\d{2}-\d{2}`
  else return null
  return mark ? `${mark}[ \\t]+${date}` : `(?<!\\d)${date}(?!\\d)`
}

/** Whether a task text matches a search, including its closing date in any format. */
export function taskMatches(text, query) {
  const needle = query.trim()
  if (!needle) return true
  const pattern = taskDateQuery(needle)
  if (pattern) return new RegExp(pattern, 'u').test(text)
  return text.toLocaleLowerCase().includes(needle.toLocaleLowerCase())
}
