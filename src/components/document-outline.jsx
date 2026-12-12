import { t } from '../i18n.js'
import { shortcutKeys } from '../shortcut-registry.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ListTree, X, Search, ChevronRight, ListOrdered } from 'lucide-react'
import { ShortcutButton } from './shortcut-button.jsx'
import { markdownTree } from '../markdown-model.js'

const label = (node) =>
  node.type === 'html' ? '' : (node.value ?? (node.children ?? []).map(label).join(''))

export function DocumentOutline({
  body,
  viewRef,
  onNavigate,
  className = '',
  closeOnNavigate = false,
  iconSize = 18,
}) {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(new Set())
  useEffect(() => {
    const toggle = () => setOpen((value) => !value)
    window.addEventListener('sloth:toggle-outline', toggle)
    return () => window.removeEventListener('sloth:toggle-outline', toggle)
  }, [])
  const nodes = useMemo(
    () => markdownTree(body).children.filter((node) => node.type === 'heading'),
    [body],
  )
  const headings = useMemo(
    () =>
      open
        ? nodes.map((node) => ({ depth: node.depth, position: node.position, title: label(node) }))
        : nodes,
    [nodes, open],
  )
  const [query, setQuery] = useState('')
  const [current, setCurrent] = useState(0)
  const nav = useRef(null)
  const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const term = open && headings.length > 5 ? normalize(query.trim()) : ''
  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    const outside = (e) => {
      if (!nav.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  useEffect(() => {
    if (!open || !viewRef || !headings.length) return
    let frame
    function measure() {
      frame = null
      const view = viewRef.current
      if (!view) return
      const rect = view.contentDOM.getBoundingClientRect()
      const top = nav.current.getBoundingClientRect().top + 30
      const pos = view.posAtCoords({ x: rect.left + 2, y: Math.max(rect.top + 1, top) }, false)
      setCurrent(
        Math.max(
          0,
          headings.findLastIndex((h) => h.position.start.offset <= pos),
        ),
      )
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    schedule()
    window.addEventListener('scroll', schedule, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, true)
    }
  }, [open, viewRef, headings])
  const hiddenDepths = []

  return (
    <nav
      ref={nav}
      className={`document-outline${className ? ` ${className}` : ''}${open ? ' is-open' : ''}${!headings.length && !open ? ' is-empty' : ''}`}
      aria-label={t('outline.label')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation()
          setOpen(false)
          event.currentTarget.querySelector('button')?.focus()
        }
      }}
    >
      <ShortcutButton
        className="document-outline-trigger"
        keys={shortcutKeys('outline')}
        type="button"
        label={t(open ? 'outline.close' : 'outline.open')}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <X size={iconSize} /> : <ListTree size={iconSize} />}
        {!open && !closeOnNavigate && <span aria-hidden="true">{headings.length}</span>}
      </ShortcutButton>
      {open && (
        <div className="document-outline-list">
          <div className="outline-header">
            <ListOrdered size={17} aria-hidden="true" />
            <strong>{t('outline.title')}</strong>
            <span>{headings.length}</span>
          </div>
          {headings.length > 5 && (
            <label className="outline-search">
              <Search size={15} />
              <input
                type="search"
                placeholder={t('outline.search')}
                aria-label={t('outline.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    nav.current.querySelector('.outline-link')?.click()
                  }
                }}
              />
            </label>
          )}
          <div className="outline-results">
            {term && !headings.some((h) => normalize(h.title).includes(term)) && (
              <p>{t('outline.none')}</p>
            )}
            {!headings.length && <p>{t('outline.empty')}</p>}
            {headings.map((heading, index) => {
              while (hiddenDepths.length && hiddenDepths.at(-1) >= heading.depth) hiddenDepths.pop()
              const hidden = hiddenDepths.length > 0
              const closed = collapsed.has(index)
              if (closed) hiddenDepths.push(heading.depth)
              if (term ? !normalize(heading.title).includes(term) : hidden) return null
              const children = !term && headings[index + 1]?.depth > heading.depth
              return (
                <div
                  className={`document-outline-row depth-${term ? 1 : heading.depth}`}
                  key={heading.position.start.offset}
                >
                  {children ? (
                    <button
                      type="button"
                      className="outline-branch"
                      aria-label={t(
                        closed ? 'outline.expandChildren' : 'outline.collapseChildren',
                        {
                          title: heading.title,
                        },
                      )}
                      aria-expanded={!closed}
                      onClick={() =>
                        setCollapsed((previous) => {
                          const next = new Set(previous)
                          if (next.has(index)) next.delete(index)
                          else next.add(index)
                          return next
                        })
                      }
                    >
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="outline-leaf" aria-hidden="true" />
                  )}
                  <button
                    type="button"
                    className="outline-link"
                    aria-current={viewRef && index === current ? 'location' : undefined}
                    title={heading.title}
                    onClick={() => {
                      if (closeOnNavigate) setOpen(false)
                      onNavigate(heading.position.start.offset, heading.position.start.line)
                    }}
                  >
                    {heading.title}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </nav>
  )
}
