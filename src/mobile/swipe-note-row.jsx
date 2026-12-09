import { useEffect, useRef, useState } from 'react'
import { Pin, PinOff, Trash2 } from 'lucide-react'
import { t } from '../i18n.js'
import { triggerHaptic } from './haptics.js'

// Keep vertical scrolling native. Only a clearly horizontal gesture owns a row: to the left
// it moves the note to the trash, to the right it pins or unpins it.
const THRESHOLD = 88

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
  const [distance, setDistance] = useState(0)
  const [tracking, setTracking] = useState(false)
  function cancel() {
    gesture.current = null
    setTracking(false)
    setDistance(0)
  }
  useEffect(() => {
    if (!tracking) return
    const reset = () => cancel()
    const preventHorizontalScroll = (event) => {
      if (gesture.current?.horizontal) event.preventDefault()
    }
    document.addEventListener('touchmove', preventHorizontalScroll, { passive: false })
    document.addEventListener('scroll', reset, true)
    window.addEventListener('blur', reset)
    return () => {
      document.removeEventListener('touchmove', preventHorizontalScroll)
      document.removeEventListener('scroll', reset, true)
      window.removeEventListener('blur', reset)
    }
  }, [tracking])
  return (
    <div
      className="mobile-swipe-row"
      data-swipe-ready={Math.abs(distance) >= THRESHOLD || undefined}
      data-swipe-side={distance > 0 ? 'pin' : distance < 0 ? 'trash' : undefined}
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
        setTracking(true)
        gesture.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          horizontal: false,
        }
      }}
      onPointerMove={(event) => {
        const start = gesture.current
        if (!start || start.id !== event.pointerId || !enabled) {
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
        const nextDistance = Math.max(-160, Math.min(onPin ? 160 : 0, dx))
        if (Math.abs(nextDistance) >= THRESHOLD && !start.thresholdReached) {
          start.thresholdReached = true
          triggerHaptic('threshold')
        } else if (Math.abs(nextDistance) < THRESHOLD) {
          start.thresholdReached = false
        }
        setDistance(nextDistance)
      }}
      onPointerUp={(event) => {
        const start = gesture.current
        const done = enabled && start?.id === event.pointerId && start.horizontal
        const moved = done ? event.clientX - start.x : 0
        cancel()
        // Let the browser finish pointer/click dispatch before changing the captured row.
        if (moved <= -THRESHOLD) requestAnimationFrame(onTrash)
        else if (onPin && moved >= THRESHOLD) requestAnimationFrame(onPin)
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
      <div className="mobile-swipe-hint" aria-hidden="true" hidden={distance >= 0}>
        <Trash2 size={22} />
        <span>{trashLabel}</span>
      </div>
      <div className="mobile-swipe-hint is-pin" aria-hidden="true" hidden={distance <= 0}>
        <PinIcon size={22} />
        <span>{pinLabel}</span>
      </div>
      <div className="mobile-swipe-content" style={{ transform: `translateX(${distance}px)` }}>
        {children}
      </div>
    </div>
  )
}
