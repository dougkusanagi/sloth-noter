import { currentLanguage, t } from '../i18n.js'
import { isoDate, taskDateLabel } from '../task-dates.js'
import { taskIcon } from './task-icons.js'

export const DATE_KINDS = ['due', 'scheduled', 'start']

const parse = (iso) => {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 ? date : null
}
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

/** Same day `count` months away; a shorter month ends earlier (January 31 → February 28). */
function addMonths(date, count) {
  const last = new Date(date.getFullYear(), date.getMonth() + count + 1, 0)
  return new Date(last.getFullYear(), last.getMonth(), Math.min(date.getDate(), last.getDate()))
}

/** Today, tomorrow and the next Monday. */
export function quickDates(now = new Date()) {
  const toMonday = (8 - now.getDay()) % 7 || 7
  return [
    ['today', addDays(now, 0)],
    ['tomorrow', addDays(now, 1)],
    ['nextWeek', addDays(now, toMonday)],
  ].map(([id, date]) => ({ id, iso: isoDate(date) }))
}

function button(className, text) {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  if (text) element.textContent = text
  return element
}

/**
 * Fills `host` with a calendar for one task date. `onPick` receives the ISO date, or null to
 * remove it; `onBack` returns to the menu, when the calendar was opened from it. The calendar
 * is drawn here because the native date picker does not exist in every app webview.
 */
export function renderDatePicker(host, { kind, value, onPick, onBack }) {
  const language = currentLanguage()
  const format = (options) => {
    const formatter = new Intl.DateTimeFormat(language, options)
    return (date) => formatter.format(date)
  }
  const fullDate = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const monthName = format({ month: 'long', year: 'numeric' })
  const shortDate = format({ weekday: 'short', day: '2-digit', month: '2-digit' })
  const weekday = format({ weekday: 'narrow' })
  const weekdayLong = format({ weekday: 'long' })
  const today = isoDate(new Date())
  let current = (value && parse(value)) || new Date()

  const header = document.createElement('div')
  header.className = 'task-date-header'
  if (onBack) {
    const back = button('task-date-nav')
    back.append(taskIcon('previous'))
    back.setAttribute('aria-label', t('task.dateBack'))
    back.title = t('task.dateBack')
    back.addEventListener('click', onBack)
    header.append(back)
  } else {
    header.append(taskIcon(kind))
  }
  const heading = document.createElement('div')
  const title = document.createElement('strong')
  title.textContent = t(`task.dateKind.${kind}`)
  const hint = document.createElement('small')
  hint.textContent = t(`task.dateHint.${kind}`)
  heading.append(title, hint)
  header.append(heading)

  const quick = document.createElement('div')
  quick.className = 'task-date-quick'
  for (const { id, iso } of quickDates()) {
    const item = button('task-date-option')
    const name = document.createElement('span')
    name.textContent = t(`task.date.${id}`)
    const day = document.createElement('small')
    day.textContent = shortDate(parse(iso)).replace('.', '')
    item.append(taskIcon(id), name, day)
    item.setAttribute('aria-pressed', String(iso === value))
    item.addEventListener('click', () => onPick(iso))
    quick.append(item)
  }

  const calendar = document.createElement('div')
  calendar.className = 'task-date-calendar'
  const bar = document.createElement('div')
  bar.className = 'task-date-month'
  const month = document.createElement('span')
  month.setAttribute('aria-live', 'polite')
  const previous = button('task-date-nav')
  previous.append(taskIcon('previous'))
  previous.setAttribute('aria-label', t('task.datePreviousMonth'))
  const next = button('task-date-nav')
  next.append(taskIcon('next'))
  next.setAttribute('aria-label', t('task.dateNextMonth'))
  bar.append(previous, month, next)
  const grid = document.createElement('div')
  grid.className = 'task-date-grid'
  grid.setAttribute('role', 'group')
  calendar.append(bar, grid)

  const draw = (focus) => {
    const name = monthName(current)
    month.textContent = name[0].toLocaleUpperCase(language) + name.slice(1)
    grid.setAttribute('aria-label', month.textContent)
    const first = new Date(current.getFullYear(), current.getMonth(), 1)
    const from = addDays(first, -first.getDay())
    const cells = []
    for (let i = 0; i < 7; i++) {
      const name = document.createElement('abbr')
      name.title = weekdayLong(addDays(from, i))
      name.textContent = weekday(addDays(from, i))
      name.setAttribute('aria-hidden', 'true')
      cells.push(name)
    }
    // Always six weeks, so the panel does not change size between months.
    for (let i = 0; i < 42; i++) {
      const date = addDays(from, i)
      const iso = isoDate(date)
      const day = button('task-date-day', String(date.getDate()))
      day.dataset.iso = iso
      day.setAttribute('aria-label', fullDate(date))
      day.setAttribute('aria-pressed', String(iso === value))
      if (iso === today) day.setAttribute('aria-current', 'date')
      if (date.getMonth() !== current.getMonth()) day.dataset.outside = ''
      day.tabIndex = iso === isoDate(current) ? 0 : -1
      day.addEventListener('click', () => onPick(iso))
      cells.push(day)
    }
    grid.replaceChildren(...cells)
    if (focus) grid.querySelector('[tabindex="0"]').focus()
  }
  const move = (date, focus) => {
    current = date
    draw(focus)
  }
  previous.addEventListener('click', () => move(addMonths(current, -1)))
  next.addEventListener('click', () => move(addMonths(current, 1)))
  grid.addEventListener('keydown', (event) => {
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    const months = { PageUp: -1, PageDown: 1 }[event.key]
    if (!days && !months) return
    event.preventDefault()
    move(days ? addDays(current, days) : addMonths(current, months), true)
  })
  host.replaceChildren(header, quick, calendar)
  if (value) {
    const remove = button('task-date-remove')
    remove.append(taskIcon('remove'), t('task.dateRemove'))
    remove.setAttribute(
      'aria-label',
      `${t('task.dateRemove')}: ${taskDateLabel({ kind, iso: value })}`,
    )
    remove.addEventListener('click', () => onPick(null))
    host.append(remove)
  }
  draw(true)
}
