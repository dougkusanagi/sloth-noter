// A time of day chosen by rolling two paper-like wheels, typing over them, or on a clock face.
// Drawn here because the native time pickers do not exist in every app webview.
import { triggerHaptic } from '../mobile/haptics.js'
import { t } from '../i18n.js'

const HOURS = 24
const MINUTES = 60
/** Where the hour rests while there is no time. */
const REST_HOUR = 9
const pad = (value) => String(value).padStart(2, '0')
const mod = (value, count) => ((value % count) + count) % count

/** What the person typed as `HH:MM`: `9`, `930`, `9h30` and `09:30` are accepted. */
export function parseTime(text) {
  const match = /^\s*(\d{1,2})(?:\s*[:hH.]?\s*(\d{2}))?\s*[hH]?\s*$/.exec(text)
  if (!match || Number(match[1]) > 23 || Number(match[2] ?? 0) > 59) return null
  return `${match[1].padStart(2, '0')}:${match[2] ?? '00'}`
}

/** The way from one number to another on a wheel, by the shorter side. */
export const wheelSteps = (from, to, count) => mod(to - from + count / 2, count) - count / 2

const FACE = 100
const OUTER = 82
const INNER = 53

/** The place of a number on the face, in units of a circle with radius 100. */
export function dialPoint(unit, value) {
  const inner = unit === 'hour' && (value === 0 || value > 12)
  const turn = unit === 'hour' ? (value % 12) / 12 : value / MINUTES
  const radius = inner ? INNER : OUTER
  return {
    x: radius * Math.sin(turn * 2 * Math.PI),
    y: -radius * Math.cos(turn * 2 * Math.PI),
    inner,
  }
}

/** The number at a point of the face; minutes go to the nearest multiple of `snap`. */
export function dialValue(unit, x, y, snap = 1) {
  const turn = mod(Math.atan2(x, -y) / (2 * Math.PI), 1)
  if (unit === 'minute') return (Math.round((turn * MINUTES) / snap) * snap) % MINUTES
  const hour = Math.round(turn * 12) % 12
  const inner = Math.hypot(x, y) < (OUTER + INNER) / 2
  return inner ? (hour ? hour + 12 : 0) : hour || 12
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** One wheel: drag, flick, scroll, click a neighbor, use the arrows or type over the number. */
function createWheel({ count, label, page, rest, onTurn, onType, onFocus, onLeave, onSubmit }) {
  const element = document.createElement('div')
  element.className = 'task-wheel'
  const strip = document.createElement('div')
  strip.className = 'task-wheel-strip'
  strip.setAttribute('aria-hidden', 'true')
  const rows = Array.from({ length: 5 }, () => document.createElement('span'))
  strip.append(...rows)
  const input = document.createElement('input')
  input.type = 'text'
  input.inputMode = 'numeric'
  input.autocomplete = 'off'
  input.maxLength = 5
  input.placeholder = '--'
  input.setAttribute('role', 'spinbutton')
  input.setAttribute('aria-label', label)
  input.setAttribute('aria-valuemin', '0')
  input.setAttribute('aria-valuemax', String(count - 1))
  element.append(strip, input)

  let value = null
  let position = rest
  let frame = 0
  let drag = null
  let dragged = false
  let scrolled = 0

  function paint() {
    const middle = Math.round(position)
    rows.forEach((row, index) => {
      const at = middle + index - 2
      const offset = at - position
      const number = mod(at, count)
      row.textContent = value === null && index === 2 ? '--' : pad(number)
      row.style.transform = `translateY(${offset * 100}%) rotateX(${offset * -32}deg)`
      row.style.opacity = String(Math.max(0, 1 - Math.abs(offset) * 0.45))
      row.toggleAttribute('data-middle', index === 2)
    })
  }
  function stop() {
    cancelAnimationFrame(frame)
    delete element.dataset.rolling
  }
  function rollTo(target) {
    stop()
    const from = position
    const distance = target - from
    if (!distance || still() || !element.isConnected) {
      position = mod(target, count)
      return paint()
    }
    element.dataset.rolling = ''
    const length = Math.min(700, 160 + Math.abs(distance) * 45)
    let begin = null
    const tick = (now) => {
      begin ??= now
      const part = Math.min(1, (now - begin) / length)
      position = from + distance * (1 - (1 - part) ** 3)
      if (part < 1 && element.isConnected) frame = requestAnimationFrame(tick)
      else {
        position = mod(target, count)
        delete element.dataset.rolling
      }
      paint()
    }
    frame = requestAnimationFrame(tick)
  }
  function describe() {
    if (value === null) {
      input.value = ''
      input.removeAttribute('aria-valuenow')
      input.setAttribute('aria-valuetext', t('task.timeNone'))
    } else {
      input.value = pad(value)
      input.setAttribute('aria-valuenow', String(value))
      input.setAttribute('aria-valuetext', pad(value))
    }
    element.toggleAttribute('data-empty', value === null)
  }
  /** Shows a number; `typed` keeps what is being written in the field. */
  function set(next, { typed = false } = {}) {
    const same = next === value
    value = next
    const text = input.value
    describe()
    if (typed) input.value = text
    if (same && !typed) return paint()
    const target = next ?? rest
    if (typed) {
      stop()
      position = target
      paint()
    } else rollTo(position + wheelSteps(position, target, count))
  }
  /** Turns by hand: the number counts at once, and the paper gets there by itself. */
  function turn(steps) {
    value = mod((value ?? rest) + steps, count)
    describe()
    rollTo(position + wheelSteps(position, value, count))
    onTurn(value)
  }

  element.addEventListener('mousedown', (event) => event.preventDefault())
  element.addEventListener('pointerdown', (event) => {
    if (event.button || event.isPrimary === false) return
    onFocus()
    stop()
    dragged = false
    drag = { y: event.clientY, from: position, last: event.clientY, at: event.timeStamp, speed: 0 }
    element.setPointerCapture(event.pointerId)
  })
  element.addEventListener('pointermove', (event) => {
    if (!drag) return
    if (!dragged && Math.abs(event.clientY - drag.y) < 4) return
    dragged = true
    element.dataset.rolling = ''
    const height = strip.clientHeight
    const elapsed = event.timeStamp - drag.at
    if (elapsed > 0) {
      const speed = (drag.last - event.clientY) / height / elapsed
      drag.speed = drag.speed * 0.4 + speed * 0.6
      drag.last = event.clientY
      drag.at = event.timeStamp
    }
    position = drag.from + (drag.y - event.clientY) / height
    const next = mod(Math.round(position), count)
    if (next !== value) {
      value = next
      describe()
      if (event.pointerType === 'touch') triggerHaptic('heading')
      onTurn(value)
    }
    paint()
  })
  const drop = (event) => {
    if (!drag) return
    const { speed, at } = drag
    drag = null
    if (!dragged) return rollTo(Math.round(position))
    // A flick keeps rolling; a finger that stopped before letting go does not.
    const flick = event.type === 'pointerup' && event.timeStamp - at < 60 ? speed * 180 : 0
    const target = Math.round(position + Math.max(-count / 2, Math.min(count / 2, flick)))
    value = mod(target, count)
    describe()
    rollTo(target)
    onTurn(value)
  }
  element.addEventListener('pointerup', drop)
  element.addEventListener('pointercancel', drop)
  element.addEventListener('click', (event) => {
    if (dragged) return
    const box = element.getBoundingClientRect()
    const steps = Math.round((event.clientY - box.top - box.height / 2) / strip.clientHeight)
    if (steps) turn(steps)
    else {
      input.focus()
      input.select()
    }
  })
  element.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      onFocus()
      // One notch of a mouse is one number; a trackpad adds up small moves.
      scrolled += event.deltaMode ? Math.sign(event.deltaY) * 40 : event.deltaY
      const steps = Math.trunc(scrolled / 40)
      if (!steps) return
      scrolled = 0
      turn(Math.sign(steps) * Math.min(3, Math.abs(steps)))
    },
    { passive: false },
  )
  input.addEventListener('focus', () => {
    onFocus()
    input.select()
  })
  input.addEventListener('blur', () => {
    describe()
    onLeave()
  })
  input.addEventListener('input', () => onType(input.value.trim()))
  input.addEventListener('keydown', (event) => {
    const steps = { ArrowUp: 1, ArrowDown: -1, PageUp: page, PageDown: -page }[event.key]
    if (steps) {
      event.preventDefault()
      turn(steps)
      input.select()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      onSubmit()
    }
  })
  describe()
  paint()
  return { element, input, set }
}

const SVG = 'http://www.w3.org/2000/svg'
const shape = (name, attributes) => {
  const element = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}

/** The clock face. For the pointer only: the wheels offer the same to keyboards and readers. */
function createDial({ onPick, onDone }) {
  const face = shape('svg', {
    viewBox: '-100 -100 200 200',
    class: 'task-dial',
    'aria-hidden': true,
  })
  const hand = shape('line', { x1: 0, y1: 0, class: 'task-dial-hand' })
  const knob = shape('circle', { r: 16, class: 'task-dial-knob' })
  const dot = shape('circle', { r: 2, class: 'task-dial-minute' })
  const numbers = shape('g', {})
  face.append(
    shape('circle', { r: FACE, class: 'task-dial-face' }),
    hand,
    knob,
    dot,
    shape('circle', { r: 3, class: 'task-dial-center' }),
    numbers,
  )
  let unit = 'hour'
  let shown = null
  function draw(nextUnit, value) {
    if (nextUnit !== shown) {
      shown = nextUnit
      const list =
        nextUnit === 'hour'
          ? Array.from({ length: HOURS }, (_, hour) => hour)
          : Array.from({ length: 12 }, (_, index) => index * 5)
      numbers.replaceChildren(
        ...list.map((number) => {
          const { x, y, inner } = dialPoint(nextUnit, number)
          const text = shape('text', { x, y, 'data-value': number })
          if (inner) text.dataset.inner = ''
          text.textContent = nextUnit === 'hour' && number ? String(number) : pad(number)
          return text
        }),
      )
    }
    unit = nextUnit
    const empty = value === null
    const { x, y } = dialPoint(unit, value ?? 0)
    for (const part of [hand, knob, dot]) part.toggleAttribute('hidden', empty)
    hand.setAttribute('x2', x)
    hand.setAttribute('y2', y)
    for (const part of [knob, dot]) {
      part.setAttribute('cx', x)
      part.setAttribute('cy', y)
    }
    // Between two numbers of the face, a dot shows the exact minute.
    if (unit === 'hour' || value % 5 === 0) dot.setAttribute('hidden', '')
    for (const text of numbers.children)
      text.toggleAttribute('data-current', !empty && Number(text.dataset.value) === value)
  }
  let start = null
  let moved = false
  const pick = (event) => {
    const box = face.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * 200 - 100
    const y = ((event.clientY - box.top) / box.height) * 200 - 100
    // The middle has no direction.
    if (Math.hypot(x, y) < 12) return
    // A click goes to the marked minutes; dragging reaches every one of them.
    onPick(unit, dialValue(unit, x, y, moved ? 1 : 5))
  }
  face.addEventListener('pointerdown', (event) => {
    if (event.button || event.isPrimary === false) return
    event.preventDefault()
    start = { x: event.clientX, y: event.clientY }
    moved = false
    face.setPointerCapture(event.pointerId)
    pick(event)
  })
  face.addEventListener('pointermove', (event) => {
    if (!start) return
    moved ||= Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4
    if (moved) pick(event)
  })
  face.addEventListener('pointerup', () => {
    if (!start) return
    start = null
    onDone(unit)
  })
  face.addEventListener('pointercancel', () => (start = null))
  return { element: face, draw }
}

/**
 * The time of one task date. `value` is `HH:MM` or empty. `onChange` receives the same, or null
 * while what is typed is not a time. `set` changes it from outside without calling `onChange`.
 */
export function createTimePicker({ value, optional, onChange, onSubmit }) {
  const element = document.createElement('div')
  element.className = 'task-clock'
  let hour = null
  let minute = null
  let unit = 'hour'

  const text = () => (hour === null ? '' : `${pad(hour)}:${pad(minute)}`)
  function show(next) {
    if (next) unit = next
    for (const [name, tab] of Object.entries(tabs))
      tab.setAttribute('aria-pressed', String(name === unit))
    hours.element.toggleAttribute('data-active', unit === 'hour')
    minutes.element.toggleAttribute('data-active', unit === 'minute')
    dial.draw(unit, unit === 'hour' ? hour : minute)
  }
  function change(part, number, typed) {
    if (part === 'hour') {
      hour = number
      minute ??= 0
    } else {
      minute = number
      hour ??= REST_HOUR
    }
    if (part === 'hour') hours.set(hour, { typed })
    else minutes.set(minute, { typed })
    if (part === 'hour') minutes.set(minute)
    else hours.set(hour)
    show(part)
    onChange(text())
  }
  function set(next) {
    ;[hour, minute] = next ? next.split(':').map(Number) : [null, null]
    hours.set(hour)
    minutes.set(minute)
    show()
  }
  function type(part, written) {
    // After a one-digit hour the field already moved on, so the separator lands in the minutes.
    if (part === 'minute' && /^[:hH.]/.test(written)) {
      written = written.slice(1).trim()
      if (!written) return
    }
    if (!written) {
      // Erasing the hour removes the time; otherwise an empty field is the start of another number.
      if (part === 'minute' || !optional) return
      hour = minute = null
      hours.set(null, { typed: true })
      minutes.set(null)
      show()
      onChange('')
      return
    }
    if (written.length > 2) {
      // A whole time, typed or pasted: "1430", "14:30", "9h30".
      const whole = parseTime(written)
      if (!whole) return onChange(null)
      set(whole)
      onChange(whole)
      return
    }
    const number = /^\d+$/.test(written) ? Number(written) : NaN
    const count = part === 'hour' ? HOURS : MINUTES
    if (!(number < count)) return onChange(null)
    change(part, number, true)
    // No second digit fits after a 3 in the hours, so the minutes come next.
    if (part === 'hour' && (written.length === 2 || number * 10 >= HOURS)) minutes.input.focus()
  }
  const wheel = (part, count, page, rest) =>
    createWheel({
      count,
      page,
      rest,
      label: t(part === 'hour' ? 'task.timeHour' : 'task.timeMinute'),
      onTurn: (number) => change(part, number),
      onType: (written) => type(part, written),
      onFocus: () => show(part),
      // What was not a time goes away, and the last good one stays.
      onLeave: () => onChange(text()),
      onSubmit,
    })
  const tab = (part, name) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'task-clock-tab'
    button.textContent = name
    button.title = t(part === 'hour' ? 'task.dialHour' : 'task.dialMinute')
    button.setAttribute('aria-label', button.title)
    button.addEventListener('click', () => show(part))
    return button
  }
  const tabs = {
    hour: tab('hour', t('task.timeHour')),
    minute: tab('minute', t('task.timeMinute')),
  }
  const hours = wheel('hour', HOURS, 6, REST_HOUR)
  const minutes = wheel('minute', MINUTES, 5, 0)
  const colon = document.createElement('span')
  colon.className = 'task-clock-colon'
  colon.textContent = ':'
  colon.setAttribute('aria-hidden', 'true')
  const wheels = document.createElement('div')
  wheels.className = 'task-wheels'
  wheels.append(hours.element, colon, minutes.element)
  const choice = document.createElement('div')
  choice.className = 'task-clock-tabs'
  choice.append(tabs.hour, tabs.minute)
  const dial = createDial({
    onPick: (part, number) => change(part, number),
    onDone: (part) => part === 'hour' && show('minute'),
  })
  element.append(wheels, choice, dial.element)
  set(value)
  return { element, set, focus: () => hours.input.focus() }
}
