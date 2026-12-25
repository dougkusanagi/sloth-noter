const REDUCED = '(prefers-reduced-motion: reduce)'
const SETTLE = 'transform 0.28s cubic-bezier(0.32, 0.72, 0, 1)'
const FLICK = 0.5 // px per ms

/**
 * Lets a bottom sheet be dragged down to close. While the finger is down the sheet follows it
 * without any transition, and the scrim fades with it. Letting go closes it after 120px or a third of its
 * height or a quick flick; otherwise it returns. `canStart(event)` says where a drag may begin.
 * Returns the function that detaches it.
 */
export function dragToClose(sheet, { scrim, canStart, onClose }) {
  let drag = null
  let closing = false
  const fade = (moved) => {
    if (!scrim) return
    const left = Math.max(0, 1 - moved / sheet.offsetHeight)
    scrim.style.backgroundColor = moved ? `rgb(0 0 0 / ${(40 * left).toFixed(1)}%)` : ''
  }
  const position = () => new DOMMatrix(getComputedStyle(sheet).transform).m42

  const down = (event) => {
    if (closing || drag || event.button !== 0 || !canStart(event)) return
    // A sheet still returning is caught where it is.
    const from = position()
    // The start counts too: a quick flick can arrive as a single move.
    const samples = [[event.timeStamp, event.clientY]]
    drag = { id: event.pointerId, y: event.clientY - from, moved: from, samples }
    sheet.style.transition = 'none'
    sheet.style.transform = `translateY(${from}px)`
    try {
      sheet.setPointerCapture(event.pointerId)
    } catch {
      /* synthetic or already-ended pointer */
    }
  }
  const move = (event) => {
    if (drag?.id !== event.pointerId) return
    drag.moved = Math.max(0, event.clientY - drag.y)
    drag.samples.push([event.timeStamp, event.clientY])
    while (drag.samples.length > 2 && event.timeStamp - drag.samples[0][0] > 80)
      drag.samples.shift()
    sheet.style.transform = `translateY(${drag.moved}px)`
    fade(drag.moved)
  }
  const settle = (to, done) => {
    const still = matchMedia(REDUCED).matches
    sheet.style.transition = still ? 'none' : SETTLE
    sheet.style.transform = to ? `translateY(${to}px)` : ''
    fade(to)
    if (still || !done) done?.()
    else setTimeout(done, 180)
  }
  const end = (event) => {
    if (drag?.id !== event.pointerId) return
    const { moved, samples } = drag
    drag = null
    const [first, last] = [samples[0], samples.at(-1)]
    // Holding still before letting go is not a flick.
    const recent = event.timeStamp - last[0] < 80
    const speed = recent && last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0
    const far = moved > Math.min(120, sheet.offsetHeight / 3)
    if (event.type === 'pointerup' && speed > -FLICK && (far || (speed > FLICK && moved > 12))) {
      closing = true
      settle(sheet.offsetHeight, onClose)
    } else settle(0)
  }
  // Otherwise the browser takes the gesture to scroll the sheet.
  const keep = (event) => drag && event.cancelable && event.preventDefault()

  sheet.addEventListener('pointerdown', down)
  sheet.addEventListener('pointermove', move)
  sheet.addEventListener('pointerup', end)
  sheet.addEventListener('pointercancel', end)
  sheet.addEventListener('touchmove', keep, { passive: false })
  return () => {
    sheet.removeEventListener('pointerdown', down)
    sheet.removeEventListener('pointermove', move)
    sheet.removeEventListener('pointerup', end)
    sheet.removeEventListener('pointercancel', end)
    sheet.removeEventListener('touchmove', keep)
  }
}
