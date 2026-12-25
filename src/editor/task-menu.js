import { TASK_STATUSES } from '../tasks.js'
import {
  stripTaskDates,
  taskDateLabel,
  taskDates,
  taskDayText,
  taskDueState,
} from '../task-dates.js'
import { triggerHaptic } from '../mobile/haptics.js'
import { taskIcon } from './task-icons.js'
import { allowReminders } from '../reminder-notifications.js'
import { DATE_KINDS, quickDates, renderDatePicker } from './task-date-picker.js'
import { t } from '../i18n.js'
import { dragToClose } from '../mobile/sheet-drag.js'

let closeOpenMenu = null
let stepBack = null

/** Android back button: leaves the calendar or closes the menu. False when none is open. */
export function backInTaskMenu() {
  if (!stepBack) return false
  stepBack()
  return true
}

/** The task text without its inline Markdown, for the title of the sheet. */
const plainText = (text) =>
  text
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, caption) => caption ?? target)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, '$2')
    .trim()

/**
 * Small menu with the five task statuses and the task dates, opened at the pointer (right
 * click, long press or the menu key). Arrow keys move, Enter picks, 1 to 5 set the status, Escape
 * closes; focus returns to `restoreFocus`. `dates` is `{ text, onChange(kind, value | null) }`; with
 * `dateKind`
 * the calendar of that date opens at once. On mobile the menu is a sheet at the bottom.
 */
export function openTaskMenu({
  x,
  y,
  current,
  onSelect,
  onUnarchive,
  extra = [],
  dates,
  dateKind,
  restoreFocus,
  statuses = true,
  label = t(statuses ? 'task.statusMenu' : 'task.dates'),
}) {
  closeOpenMenu?.()
  // On mobile the menu is a sheet over a scrim, like the others; the scrim takes the tap that
  // closes it, so the note below does not. Inside a modal dialog the rest of the page is inert.
  const shell = document.querySelector('.mobile-shell')
  const scrim = shell && document.createElement('div')
  const menu = document.createElement('div')
  menu.className = 'task-status-menu'
  const root = scrim ?? menu
  let items = []
  let goBack = null
  // Lifting the finger that opened the menu clicks whatever is now under it. Only a press that
  // starts in the menu counts; keyboard clicks have no `detail`.
  let pressedHere = false
  root.addEventListener('pointerdown', () => (pressedHere = true), true)
  root.addEventListener(
    'click',
    (event) => {
      if (pressedHere || !event.detail) return
      event.preventDefault()
      event.stopPropagation()
    },
    true,
  )

  function span(text, className = '') {
    const element = document.createElement('span')
    element.className = className
    element.textContent = text
    return element
  }
  function row(className, role, content, onClick) {
    const item = document.createElement('button')
    item.type = 'button'
    item.className = `task-status-item ${className}`.trim()
    item.setAttribute('role', role)
    item.append(...content)
    item.addEventListener('click', onClick)
    items.push(item)
    return item
  }
  function group(className, title, rows) {
    const element = document.createElement('div')
    element.className = `task-menu-group ${className}`
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', title)
    const caption = span(title, 'task-menu-caption')
    caption.setAttribute('aria-hidden', 'true')
    element.append(caption, ...rows)
    return element
  }
  const run =
    (action) =>
    (...args) => {
      close()
      action(...args)
    }

  function dateRows() {
    const stamps = taskDates(dates.text)
    // A finished task rarely gets a new date: only the four rows, without the shortcuts.
    const finished = ['done', 'canceled'].includes(current)
    return DATE_KINDS.map((kind) => {
      const stamp = stamps.find((entry) => entry.kind === kind)
      const line = document.createElement('div')
      line.className = 'task-date-line'
      line.setAttribute('role', 'none')
      const value = span(stamp ? taskDayText(stamp.value) : '', 'task-date-value')
      if (stamp) value.dataset.set = ''
      if (kind === 'due' && stamp && !stamp.closed && taskDueState(stamp.value) === 'overdue')
        value.dataset.overdue = ''
      const item = row(
        'task-date-row',
        'menuitem',
        [taskIcon(kind), span(t(`task.dateKind.${kind}`)), value],
        () => showDate(kind, true),
      )
      item.dataset.dateKind = kind
      item.title = t(`task.dateHint.${kind}`)
      item.setAttribute('aria-haspopup', 'dialog')
      line.append(item)
      const shortcuts = !stamp && !finished && ['due', 'scheduled'].includes(kind)
      if (shortcuts)
        for (const { id, iso } of quickDates().slice(0, 2)) {
          const chip = row(
            'task-date-chip',
            'menuitem',
            [span(t(`task.date.${id}`))],
            run(() => dates.onChange(kind, iso)),
          )
          chip.setAttribute('aria-label', `${t(`task.date.${id}`)}: ${t(`task.dateKind.${kind}`)}`)
          line.append(chip)
        }
      if (stamp) {
        const clear = row(
          'task-date-clear',
          'menuitem',
          [taskIcon('clear')],
          run(() => dates.onChange(kind, null)),
        )
        clear.title = t('task.dateRemove')
        clear.setAttribute('aria-label', `${t('task.dateRemove')}: ${taskDateLabel(stamp)}`)
        line.append(clear)
      } else if (!shortcuts) item.append(taskIcon('next'))
      return line
    })
  }
  function statusRows() {
    return TASK_STATUSES.map((status, index) => {
      const dot = span('', 'task-status-dot')
      dot.setAttribute('aria-hidden', 'true')
      const name = t(`task.status.${status}`)
      const item = row(
        '',
        'menuitemradio',
        [dot, span(name)],
        run(() => onSelect(status)),
      )
      item.dataset.status = status
      item.title = `${name} (${index + 1})`
      item.setAttribute('aria-keyshortcuts', `${index + 1} Alt+${index + 1}`)
      item.setAttribute('aria-checked', String(status === current))
      return item
    })
  }

  function showMenu(focusKind) {
    items = []
    goBack = null
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', label)
    delete menu.dataset.view
    const content = []
    const name = dates && plainText(stripTaskDates(dates.text))
    if (name) content.push(span(name, 'task-menu-title'))
    if (statuses) content.push(group('task-menu-statuses', t('task.groupStatus'), statusRows()))
    if (dates) content.push(group('task-menu-dates', t('task.groupDates'), dateRows()))
    const more = extra.map((entry) =>
      row(
        'task-extra',
        'menuitem',
        [taskIcon(entry.icon ?? 'move'), span(entry.label)],
        run(entry.onSelect),
      ),
    )
    if (onUnarchive)
      more.push(
        row(
          'task-unarchive',
          'menuitem',
          [taskIcon('unarchive'), span(t('task.unarchive'))],
          run(onUnarchive),
        ),
      )
    if (more.length)
      content.push(group('task-menu-more', content.length ? t('task.groupMore') : label, more))
    menu.replaceChildren(...content)
    place()
    const start = focusKind
      ? items.find((item) => item.dataset.dateKind === focusKind)
      : (items.find((item) => item.dataset.status === current) ?? items[0])
    start?.focus({ preventScroll: true })
  }

  /** Up and down go between the lines of the menu; left and right, inside one of them. */
  function moveFocus(key) {
    const lineOf = (item) => item.closest('.task-date-line, .task-menu-statuses') ?? item
    const lines = [...new Set(items.map(lineOf))]
    const at = lines.indexOf(document.activeElement && lineOf(document.activeElement))
    const inLine = (line) => items.filter((item) => lineOf(item) === line)
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const row = inLine(lines[at])
      const next = row.indexOf(document.activeElement) + (key === 'ArrowRight' ? 1 : -1)
      row[Math.max(0, Math.min(row.length - 1, next))]?.focus()
      return
    }
    const step = key === 'ArrowDown' ? 1 : -1
    const row = inLine(lines[(at + step + lines.length) % lines.length])
    ;(row.find((item) => item.dataset.status === current) ?? row[0]).focus()
  }

  function showDate(kind, fromMenu) {
    items = []
    goBack = fromMenu ? () => showMenu(kind) : null
    menu.setAttribute('role', 'dialog')
    menu.setAttribute('aria-label', t(`task.dateKind.${kind}`))
    menu.dataset.view = 'date'
    renderDatePicker(menu, {
      kind,
      value: taskDates(dates.text).find((stamp) => stamp.kind === kind)?.value ?? null,
      text: dates.text,
      onPick: run((value) => {
        dates.onChange(kind, value)
        if (kind === 'reminder' && value) void allowReminders()
      }),
      onBack: goBack ?? undefined,
      onResize: place,
    })
    menu.scrollTop = 0
    place()
  }

  function place() {
    if (scrim) return
    // The entrance animation scales the box; its layout size does not change.
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`
  }

  const close = () => {
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('keydown', keys, true)
    root.remove()
    closeOpenMenu = null
    stepBack = null
    restoreFocus?.()
  }
  // Escape and the Android back button leave the calendar first, then the menu.
  const back = () => (goBack ? goBack() : close())
  const outside = (event) => {
    if (!root.contains(event.target)) close()
  }
  const keys = (event) => {
    menu.dataset.keyboard = ''
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      back()
    } else if (event.key === 'Tab') {
      // Focus stays in the menu while it is open.
      const stops = [...menu.querySelectorAll('button, input')].filter(
        (item) => item.tabIndex >= 0 && !item.disabled && !item.hidden,
      )
      const at = stops.indexOf(document.activeElement)
      event.preventDefault()
      stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus()
    } else if (items.length && /^Arrow/.test(event.key)) {
      event.preventDefault()
      moveFocus(event.key)
    } else if (
      statuses &&
      !event.ctrlKey &&
      !event.metaKey &&
      menu.dataset.view !== 'date' &&
      /^[1-5]$/.test(event.key)
    ) {
      event.preventDefault()
      event.stopPropagation()
      items.find((item) => item.dataset.status === TASK_STATUSES[event.key - 1])?.click()
    }
  }
  if (scrim) {
    scrim.className = 'mobile-scrim task-menu-scrim'
    scrim.append(menu)
    // The top of the sheet, where the bar is, also between the title and the buttons.
    dragToClose(menu, {
      scrim,
      canStart: (event) =>
        menu.scrollTop <= 0 &&
        event.clientY - menu.getBoundingClientRect().top < 64 &&
        !event.target.closest('button, input'),
      onClose: () => close(),
    })
    scrim.addEventListener('click', (event) => event.target === scrim && close())
  }
  const host = document.querySelector('dialog.board-modal[open]') ?? shell ?? document.body
  host.append(root)
  if (dateKind && dates) showDate(dateKind, false)
  else showMenu()
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('keydown', keys, true)
  closeOpenMenu = close
  stepBack = back
}

const PRESS_DELAY = 550
const PRESS_SLOP = 10

/** Opens the menu on a long press (touch or pen), where there is no right click. */
export function onLongPress(element, open, delay = PRESS_DELAY) {
  const press = longPress((x, y) => open(x, y), { delay })
  element.addEventListener('pointerdown', press.onPointerDown)
  element.addEventListener('pointermove', press.onPointerMove)
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'contextmenu'])
    element.addEventListener(type, press.cancel)
  // The click that ends a long press must not also toggle the task.
  element.addEventListener('click', press.onClickCapture, true)
}

function longPress(open, { delay = PRESS_DELAY } = {}) {
  let timer = null
  let start = null
  let pressed = false
  const cancel = () => clearTimeout(timer)
  return {
    cancel,
    onPointerDown(event) {
      cancel()
      pressed = false
      if (event.pointerType === 'mouse' || event.isPrimary === false) return
      const { clientX, clientY, target } = event
      start = { x: clientX, y: clientY }
      timer = setTimeout(() => {
        pressed = true
        triggerHaptic('threshold')
        open(clientX, clientY, target)
      }, delay)
    },
    onPointerMove(event) {
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > PRESS_SLOP)
        cancel()
    },
    onClickCapture(event) {
      if (!pressed) return
      pressed = false
      event.preventDefault()
      event.stopPropagation()
      event.nativeEvent?.stopImmediatePropagation?.()
      event.stopImmediatePropagation?.()
    },
  }
}

// One finger presses one task at a time, so a single press is shared by every row.
let pressOpen = null
const sharedPress = longPress((x, y, target) => pressOpen?.(x, y, target))
const CONTROLS = 'a, button:not(.board-edit-hit), input:not(.task-checkbox), summary, textarea'

/**
 * React props that open the task menu from anywhere on a task: right click or menu key on the
 * desktop, long press on touch screens. The innermost task wins; links, buttons and selected
 * text keep their own behavior. `open` receives `(x, y, element)`.
 */
export function taskMenuProps(open) {
  if (!open) return {}
  const mine = (event) => {
    if (event.nativeEvent.taskMenuSeen || event.target.closest(CONTROLS)) return false
    event.nativeEvent.taskMenuSeen = true
    return true
  }
  return {
    onContextMenu: (event) => {
      if (event.defaultPrevented || !mine(event)) return
      if (event.nativeEvent.pointerType === 'touch') {
        // The long press timer opens the menu; this only avoids the system one.
        event.preventDefault()
        return
      }
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed && selection.containsNode(event.target, true)) return
      event.preventDefault()
      const box = event.currentTarget.getBoundingClientRect()
      open(event.clientX || box.left, event.clientY || box.bottom, event.currentTarget)
    },
    onPointerDown: (event) => {
      if (!mine(event)) return
      const element = event.currentTarget
      pressOpen = (x, y) => open(x, y, element)
      sharedPress.onPointerDown(event)
    },
    onPointerMove: sharedPress.onPointerMove,
    onPointerUp: sharedPress.cancel,
    onPointerCancel: sharedPress.cancel,
    onClickCapture: sharedPress.onClickCapture,
  }
}
