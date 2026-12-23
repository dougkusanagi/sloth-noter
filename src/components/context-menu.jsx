import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/**
 * Menu opened with the right button, at the pointer and inside the window.
 * `items` are `[Icon, label, action]`; null draws a separator.
 */
export function ContextMenu({ x, y, label, items, onClose }) {
  const menu = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onPointer = (event) => {
      if (!menu.current?.contains(event.target)) close.current()
    }
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      close.current()
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    const frame = requestAnimationFrame(() => menu.current?.querySelector('button')?.focus())
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [])
  useLayoutEffect(() => {
    // offset* ignores the opening animation, which starts scaled down.
    const { offsetWidth, offsetHeight, style } = menu.current
    style.left = `${Math.max(8, Math.min(x, window.innerWidth - offsetWidth - 8))}px`
    style.top = `${Math.max(8, Math.min(y, window.innerHeight - offsetHeight - 8))}px`
  }, [x, y, items.length])
  return createPortal(
    <div
      ref={menu}
      className="tab-context-menu library-context-menu"
      role="menu"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        const buttons = [...event.currentTarget.querySelectorAll('button')]
        const step = event.key === 'ArrowDown' ? 1 : buttons.length - 1
        buttons[(buttons.indexOf(document.activeElement) + step) % buttons.length]?.focus()
      }}
    >
      {items.map((item, index) => {
        if (!item) return <div className="table-context-menu-separator" key={index} />
        const [Icon, text, action] = item
        return (
          <button
            key={text}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose()
              action()
            }}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{text}</span>
          </button>
        )
      })}
    </div>,
    document.body,
  )
}
