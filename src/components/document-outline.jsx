import { t } from '../i18n.js'
import { shortcutKeys } from '../shortcut-registry.js'
import { useEffect, useState } from 'react'
import { ListTree, ChevronsRight, ChevronRight } from 'lucide-react'
import { ShortcutButton } from './shortcut-button.jsx'
import { markdownTree } from '../markdown-model.js'

const label = (node) =>
  node.type === 'html' ? '' : (node.value ?? (node.children ?? []).map(label).join(''))

export function DocumentOutline({
  body,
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
  const headings = markdownTree(body).children.filter((node) => node.type === 'heading')
  const hiddenDepths = []
  const previewTicks = headings.slice(0, 12)
  return (
    <nav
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
        {open ? (
          <ChevronsRight size={iconSize} />
        ) : previewTicks.length > 0 ? (
          <span className="outline-ticks" aria-hidden="true">
            {previewTicks.map((heading) => (
              <span
                key={heading.position.start.offset}
                className={`outline-tick depth-${Math.min(heading.depth, 3)}`}
              />
            ))}
          </span>
        ) : (
          <ListTree size={iconSize} />
        )}
      </ShortcutButton>
      {open && (
        <div className="document-outline-list">
          {!headings.length && <p>{t('outline.empty')}</p>}
          {headings.map((heading, index) => {
            while (hiddenDepths.length && hiddenDepths.at(-1) >= heading.depth) hiddenDepths.pop()
            const hidden = hiddenDepths.length > 0
            const closed = collapsed.has(index)
            if (closed) hiddenDepths.push(heading.depth)
            if (hidden) return null
            const children = headings[index + 1]?.depth > heading.depth
            return (
              <div
                className="document-outline-row"
                key={heading.position.start.offset}
                style={{ paddingLeft: `${(heading.depth - 1) * 12}px` }}
              >
                {children && (
                  <button
                    type="button"
                    className="outline-branch"
                    aria-label={t(closed ? 'outline.expandChildren' : 'outline.collapseChildren', {
                      title: label(heading),
                    })}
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
                    <ChevronRight
                      size={12}
                      style={{ transform: closed ? undefined : 'rotate(90deg)' }}
                    />
                  </button>
                )}
                <button
                  type="button"
                  className="outline-link"
                  title={label(heading)}
                  onClick={() => {
                    if (closeOnNavigate) setOpen(false)
                    onNavigate(heading.position.start.offset, heading.position.start.line)
                  }}
                >
                  {label(heading)}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </nav>
  )
}
