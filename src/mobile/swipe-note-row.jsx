import { useEffect, useRef } from 'react'
import { Pin, PinOff, Trash2 } from 'lucide-react'
import { t } from '../i18n.js'
import { triggerHaptic } from './haptics.js'

// Keep vertical scrolling native. Only a clearly horizontal gesture owns a row: to the left
// it moves the note to the trash, to the right it pins or unpins it.
const THRESHOLD = 88
// A quick flick counts before the threshold.
const FLICK = 0.5 // px per ms
const FLICK_DISTANCE = 32

/** Past the limit the row resists instead of stopping dead. */
function elastic(moved) {
  const over = Math.abs(moved) - 140
  return over > 0 ? Math.sign(moved) * (140 + over * 0.2) : moved
}

// The Trash reuses it with other labels: restore to the right, delete forever to the left.
export function SwipeNoteRow({
  children,
  enabled,
  onTrash,
  onPin,
  pinned = false,
  trashLabel = t('mobile.trash'),
  pinLabel = t(pinned ? 'mobile.unpin' : 'mobile.pin'),
  PinIcon = pinned ? PinOff : Pin,
}) {
  const gesture = useRef(null)
  const ignoreClick = useRef(false)
  const row = useRef(null)
  const content = useRef(null)
  const trashHint = useRef(null)
  const pinHint = useRef(null)
  const stopTracking = useRef(null)

  // Written straight to the row: a render per move would drop frames on slower phones.
  function show(distance, ready = false) {
    if (!row.current) return
    content.current.style.transform = distance ? `translateX(${distance}px)` : ''
    trashHint.current.hidden = distance >= 0
    pinHint.current.hidden = distance <= 0
    row.current.toggleAttribute('data-swipe-ready', ready)
    if (distance) row.current.dataset.swipeSide = distance > 0 ? 'pin' : 'trash'
    else delete row.current.dataset.swipeSide
  }
  function cancel() {
    gesture.current = null
    stopTracking.current?.()
    show(0)
  }
  /** The row goes on out of the screen from where the finger left it, and then acts. */
  function leave(from) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      requestAnimationFrame(onTrash)
      return
    }
    show(from, true)
    content.current
      .animate(
        [
          { transform: `translateX(${from}px)` },
          { transform: `translateX(-${row.current.offsetWidth}px)` },
        ],
        { duration: 160, easing: 'ease-out' },
      )
      .finished.catch(() => {})
      .then(() => {
        show(0)
        onTrash()
      })
  }
  function track() {
    const reset = () => cancel()
    const preventHorizontalScroll = (event) => {
      if (gesture.current?.horizontal) event.preventDefault()
    }
    document.addEventListener('touchmove', preventHorizontalScroll, { passive: false })
    document.addEventListener('scroll', reset, true)
    window.addEventListener('blur', reset)
    stopTracking.current = () => {
      stopTracking.current = null
      document.removeEventListener('touchmove', preventHorizontalScroll)
      document.removeEventListener('scroll', reset, true)
      window.removeEventListener('blur', reset)
    }
  }
  useEffect(() => () => stopTracking.current?.(), [])
  return (
    <div
      ref={row}
      className="mobile-swipe-row"
      onPointerDownCapture={(event) => {
        cancel()
        ignoreClick.current = false
        if (
          !enabled ||
          !event.isPrimary ||
          event.button !== 0 ||
          !event.target.closest('.mobile-note-open')
        )
          return
        // Leave both edges to Android/browser back and forward gestures.
        if (event.clientX <= 24 || event.clientX >= window.innerWidth - 24) return
        track()
        gesture.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          horizontal: false,
          // The start counts too: a quick flick can arrive as a single move.
          samples: [[event.timeStamp, event.clientX]],
        }
      }}
      onPointerMove={(event) => {
        const start = gesture.current
        if (!start) return
        if (start.id !== event.pointerId || !enabled) {
          cancel()
          return
        }
        const dx = event.clientX - start.x
        const dy = event.clientY - start.y
        if (Math.abs(dy) > 24 && Math.abs(dy) >= Math.abs(dx) * 0.75) {
          ignoreClick.current = true
          cancel()
          return
        }
        if (!start.horizontal) {
          if (Math.abs(dy) > 10 || (dx > 10 && !onPin)) {
            cancel()
            return
          }
          if (Math.abs(dx) <= 10) return
          if (Math.abs(dx) < Math.abs(dy) * 2) {
            cancel()
            return
          }
          start.horizontal = true
          if (event.isTrusted && event.pointerType === 'mouse')
            event.currentTarget.setPointerCapture(event.pointerId)
        }
        ignoreClick.current = true
        start.samples.push([event.timeStamp, event.clientX])
        while (start.samples.length > 2 && event.timeStamp - start.samples[0][0] > 80)
          start.samples.shift()
        const moved = onPin ? dx : Math.min(0, dx)
        const ready = Math.abs(moved) >= THRESHOLD
        if (ready && !start.ready) triggerHaptic('threshold')
        start.ready = ready
        show(elastic(moved), ready)
      }}
      onPointerUp={(event) => {
        const start = gesture.current
        const done = enabled && start?.id === event.pointerId && start.horizontal
        const moved = done ? event.clientX - start.x : 0
        const [first, last] = [start?.samples[0], start?.samples.at(-1)]
        const recent = last && event.timeStamp - last[0] < 80 && last[0] > first[0]
        const speed = recent ? (last[1] - first[1]) / (last[0] - first[0]) : 0
        const at = elastic(moved)
        cancel()
        // Moving back before letting go gives up, whatever the distance.
        const side = Math.sign(moved)
        const flick = speed * side > FLICK && Math.abs(moved) >= FLICK_DISTANCE
        const back = speed * side < -FLICK
        if (back || !(flick || Math.abs(moved) >= THRESHOLD)) return
        // Let the browser finish pointer/click dispatch before changing the captured row.
        if (side < 0) leave(at)
        else if (onPin) requestAnimationFrame(onPin)
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget) cancel()
      }}
      onClickCapture={(event) => {
        if (ignoreClick.current) {
          ignoreClick.current = false
          event.preventDefault()
          event.stopPropagation()
        }
      }}
    >
      <div ref={trashHint} className="mobile-swipe-hint" aria-hidden="true" hidden>
        <Trash2 size={22} />
        <span>{trashLabel}</span>
      </div>
      <div ref={pinHint} className="mobile-swipe-hint is-pin" aria-hidden="true" hidden>
        <PinIcon size={22} />
        <span>{pinLabel}</span>
      </div>
      <div ref={content} className="mobile-swipe-content">
        {children}
      </div>
    </div>
  )
}
