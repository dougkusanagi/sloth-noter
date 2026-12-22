import { currentLanguage, t } from '../i18n.js'
import {
  clockTime,
  dateValue,
  isoDate,
  taskDateLabel,
  taskDates,
  taskDayText,
  valueDate,
} from '../task-dates.js'
import { taskIcon } from './task-icons.js'

export const DATE_KINDS = ['due', 'scheduled', 'start', 'reminder']
const TIMES = ['09:00', '12:00', '15:00', '18:00']
const REMINDER_TIME = '09:00'
const MINUTE = 60 * 1000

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

/** The value of a date plus or minus some minutes. */
const shift = (value, minutes) => {
  const date = new Date(valueDate(value).getTime() + minutes * MINUTE)
  return dateValue(isoDate(date), clockTime(date))
}

/** What the person typed as `HH:MM`: `9`, `930`, `9h30` and `09:30` are accepted. */
export function parseTime(text) {
  const match = /^\s*(\d{1,2})(?:\s*[:hH.]?\s*(\d{2}))?\s*[hH]?\s*$/.exec(text)
  if (!match || Number(match[1]) > 23 || Number(match[2] ?? 0) > 59) return null
  return `${match[1].padStart(2, '0')}:${match[2] ?? '00'}`
}

/**
 * Shortcuts for a reminder: before the date of the task that already has a time, and the usual
 * ones. Those already over are left out.
 */
export function quickReminders(text, now = new Date()) {
  const timed = taskDates(text).find(
    (stamp) => stamp.kind !== 'reminder' && stamp.time && valueDate(stamp.value) > now,
  )
  const inOneHour = new Date(now.getTime() + 60 * MINUTE)
  const [, tomorrow, nextWeek] = quickDates(now)
  return [
    ...(timed
      ? [
          { id: 'onTime', icon: 'reminder', value: timed.value },
          { id: 'tenBefore', icon: 'clock', value: shift(timed.value, -10) },
          { id: 'hourBefore', icon: 'clock', value: shift(timed.value, -60) },
        ]
      : []),
    { id: 'inOneHour', icon: 'clock', value: dateValue(isoDate(inOneHour), clockTime(inOneHour)) },
    { id: 'tomorrow', icon: 'tomorrow', value: dateValue(tomorrow.iso, REMINDER_TIME) },
    { id: 'nextWeek', icon: 'nextWeek', value: dateValue(nextWeek.iso, REMINDER_TIME) },
  ].filter(({ value }) => valueDate(value) > now)
}

/** Where a new reminder starts: at the task's date, or at the next nine o'clock. */
function reminderStart(text, now = new Date()) {
  const stamps = taskDates(text)
  for (const kind of ['due', 'scheduled', 'start']) {
    const stamp = stamps.find((entry) => entry.kind === kind)
    const value = stamp && dateValue(stamp.iso, stamp.time ?? REMINDER_TIME)
    if (value && valueDate(value) > now) return value
  }
  const [today, tomorrow] = quickDates(now)
  const value = dateValue(today.iso, REMINDER_TIME)
  return valueDate(value) > now ? value : dateValue(tomorrow.iso, REMINDER_TIME)
}

function button(className, text) {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  if (text) element.textContent = text
  return element
}

/**
 * Fills `host` with a calendar and a time for one task date. `onPick` receives the date value,
 * or null to remove it; `onBack` returns to the menu, when the calendar was opened from it.
 * `text` is the task's text, for the suggestions of a reminder. Picking a day saves it at once,
 * except in a reminder, which needs a day and a time. The controls are drawn here because the
 * native date and time pickers do not exist in every app webview.
 */
export function renderDatePicker(
  host,
  { kind, value: stored, text = '', onPick, onBack, onResize },
) {
  const reminder = kind === 'reminder'
  const [value = null, storedTime = ''] = stored?.split(' ') ?? []
  let [day, time = ''] = (stored ?? (reminder ? reminderStart(text) : '')).split(' ')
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
  let current = (day && parse(day)) || new Date()
  const pickDay = (iso) => {
    if (time === null) return field.focus()
    if (!reminder) return onPick(dateValue(iso, time))
    day = iso
    move(parse(iso), true)
    drawSave()
  }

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
  const quicks = reminder
    ? quickReminders(text)
    : quickDates().map(({ id, iso }) => ({ id, icon: id, value: iso }))
  for (const { id, icon, value: option } of quicks) {
    const [iso, at] = option.split(' ')
    const item = button('task-date-option')
    const name = document.createElement('span')
    name.textContent = t(`task.date.${id}`)
    const when = document.createElement('small')
    when.textContent = at
      ? iso === today
        ? at
        : `${shortDate(parse(iso)).replace('.', '')}, ${at}`
      : shortDate(parse(iso)).replace('.', '')
    item.append(taskIcon(icon), name, when)
    item.setAttribute('aria-pressed', String(at ? option === stored : iso === value))
    item.addEventListener('click', () => (at ? onPick(option) : pickDay(iso)))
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
      const cell = button('task-date-day', String(date.getDate()))
      cell.dataset.iso = iso
      cell.setAttribute('aria-label', fullDate(date))
      cell.setAttribute('aria-pressed', String(iso === (reminder ? day : value)))
      if (iso === today) cell.setAttribute('aria-current', 'date')
      if (date.getMonth() !== current.getMonth()) cell.dataset.outside = ''
      cell.tabIndex = iso === isoDate(current) ? 0 : -1
      cell.addEventListener('click', () => pickDay(iso))
      cells.push(cell)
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

  // The time: typed, moved by 15 minutes or picked from the usual ones.
  const clock = document.createElement('div')
  clock.className = 'task-time'
  const clockLabel = document.createElement('label')
  clockLabel.htmlFor = 'task-time-field'
  clockLabel.append(taskIcon('clock'), t('task.time'))
  const field = document.createElement('input')
  field.id = 'task-time-field'
  field.className = 'task-time-field'
  field.type = 'text'
  field.inputMode = 'numeric'
  field.autocomplete = 'off'
  field.maxLength = 5
  field.placeholder = '--:--'
  field.value = time
  const stepper = document.createElement('div')
  stepper.className = 'task-time-stepper'
  const step = (name, minutes) => {
    const item = button('task-date-nav')
    item.append(taskIcon(name))
    item.setAttribute('aria-label', t(minutes < 0 ? 'task.timeEarlier' : 'task.timeLater'))
    item.addEventListener('click', () => {
      const [hour, minute] = (time || '08:45').split(':').map(Number)
      const total = hour * 60 + minute
      // To the next quarter of an hour in that direction, around midnight.
      const moved = minutes > 0 ? Math.floor(total / 15) + 1 : Math.ceil(total / 15) - 1
      const at = (((moved * 15) % 1440) + 1440) % 1440
      setTime(clockTime(new Date(2000, 0, 1, 0, at)))
    })
    return item
  }
  stepper.append(step('minus', -15), field, step('plus', 15))
  const presets = document.createElement('div')
  presets.className = 'task-time-presets'
  presets.setAttribute('role', 'group')
  presets.setAttribute('aria-label', t('task.timePresets'))
  for (const at of TIMES) {
    const item = button('task-time-preset', at)
    item.dataset.time = at
    item.addEventListener('click', () => setTime(at))
    presets.append(item)
  }
  if (!reminder) {
    const none = button('task-time-preset', t('task.timeNone'))
    none.dataset.time = ''
    none.addEventListener('click', () => setTime(''))
    presets.prepend(none)
  }
  clock.append(clockLabel, stepper, presets)

  const save = button('task-date-save')
  const problem = document.createElement('p')
  problem.className = 'task-time-problem'
  problem.setAttribute('role', 'status')
  const target = () => dateValue(day || today, time)
  function drawSave() {
    for (const item of presets.children)
      item.setAttribute('aria-pressed', String(item.dataset.time === time))
    field.setAttribute('aria-invalid', String(time === null))
    const past = reminder && time !== null && valueDate(target()) <= new Date()
    problem.textContent = time === null ? t('task.timeInvalid') : past ? t('task.reminderPast') : ''
    problem.hidden = !problem.textContent
    save.hidden = !reminder && time !== null && time === storedTime
    save.disabled = time === null || past
    save.textContent =
      time === null ? t('task.dateSave') : t('task.dateSaveAs', { date: taskDayText(target()) })
    onResize?.()
  }
  function setTime(next) {
    time = next
    field.value = next
    drawSave()
    // The new button must be in sight when the panel scrolls.
    if (!save.hidden) save.scrollIntoView({ block: 'nearest' })
  }
  field.addEventListener('input', () => {
    // The colon enters by itself after four digits, as in "1430".
    if (/^\d{4}$/.test(field.value))
      field.value = `${field.value.slice(0, 2)}:${field.value.slice(2)}`
    time = field.value.trim() ? parseTime(field.value) : reminder ? null : ''
    drawSave()
  })
  field.addEventListener('blur', () => time && (field.value = time))
  field.addEventListener('focus', () => field.select())
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (!save.disabled) save.click()
  })
  save.addEventListener('click', () => onPick(target()))

  host.replaceChildren(header, quick, calendar, clock, problem, save)
  drawSave()
  if (value) {
    const remove = button('task-date-remove')
    remove.append(taskIcon('remove'), t(reminder ? 'task.reminderRemove' : 'task.dateRemove'))
    remove.setAttribute(
      'aria-label',
      `${t('task.dateRemove')}: ${taskDateLabel({ kind, iso: value, time: storedTime })}`,
    )
    remove.addEventListener('click', () => onPick(null))
    host.append(remove)
  }
  draw(true)
}
