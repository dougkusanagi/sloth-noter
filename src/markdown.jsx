import { noteCover } from './note-cover.js'
import { remarkCallouts } from './callout.js'
import { remarkDocumentColors } from './document-colors.js'
import { applyChanges } from './list-indent.js'
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { currentLanguage, t } from './i18n.js'
import { remarkAccordions } from './accordion.js'
import { remarkNoteTabs } from './note-tabs.js'
import { remarkColumns } from './columns.js'
import { codeTokens, codeLanguageName } from './syntax-highlight.js'
import { CSS_COLOR_RE, CssColorSwatch, isCssLanguage } from './components/css-color-swatch.jsx'
import { ChevronDown, Copy, WrapText } from 'lucide-react'
import { remarkTags, remarkWikiLinks, findNote } from './markdown-model.js'
import { remarkSections, remarkSourceLayout } from './sections.js'
import { resolveImage } from './images.js'
import { openImageLightbox } from './image-lightbox.js'
import {
  sectionProgress,
  resolvedTasks,
  remarkPartialTasks,
  taskSettings,
  sectionChecklists,
  sectionTaskChanges,
} from './tasks.js'
import { applyTaskStatusChange } from './task-note.js'
import { setTaskDate, taskDates } from './task-dates.js'
import { TaskDateBadge } from './components/task-date-badge.jsx'
import { openTaskMenu, taskMenuProps } from './editor/task-menu.js'
import { unarchiveTask } from './task-archive.js'
import { progressLabel, progressShares } from './progress-badge.js'
import { remarkVariables } from './variables.js'
import { triggerHaptic } from './mobile/haptics.js'

function renderTextWithCssColors(text, onCopy) {
  const parts = String(text).split(CSS_COLOR_RE)
  if (parts.length === 1) return text
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <React.Fragment key={index}>
        <CssColorSwatch value={part} onCopy={onCopy} />
        {part}
      </React.Fragment>
    ) : (
      part
    ),
  )
}

function highlightedCode(tokens, cssColors = false, onCopy = null) {
  return tokens.map((token, index) =>
    typeof token === 'string' ? (
      cssColors ? (
        <React.Fragment key={index}>{renderTextWithCssColors(token, onCopy)}</React.Fragment>
      ) : (
        token
      )
    ) : (
      <span key={index} className={`token ${token.type}`}>
        {highlightedCode(
          Array.isArray(token.content) ? token.content : [token.content],
          cssColors,
          onCopy,
        )}
      </span>
    ),
  )
}
export function safeHref(value) {
  const href = value.trim()
  if (/^(https?:|mailto:)/i.test(href) || /^(#|\/|\.\/|\.\.\/)/.test(href)) return href
  return null
}
const InlineImageContext = createContext(false)

function Paragraph({ children, className }) {
  const meaningful = React.Children.toArray(children).filter(
    (child) => !(typeof child === 'string' && !child.trim()),
  )
  const isStandaloneImage =
    meaningful.length === 1 &&
    React.isValidElement(meaningful[0]) &&
    (meaningful[0].type === Image || meaningful[0].props?.node?.tagName === 'img')
  return (
    <p className={className}>
      <InlineImageContext.Provider value={!isStandaloneImage}>
        {children}
      </InlineImageContext.Provider>
    </p>
  )
}

function Image({ src, alt, title, node }) {
  const { coverOffset } = useContext(MarkdownContext)
  const inline = useContext(InlineImageContext)
  const cover = coverOffset !== undefined && coverOffset === node?.position?.start.offset
  const [failed, setFailed] = useState(false)
  const [resolved, setResolved] = useState(null)
  useEffect(() => {
    let cancelled = false
    setResolved(null)
    setFailed(false)
    resolveImage(src)
      .then((url) => {
        if (!cancelled) {
          setResolved(url)
          setFailed(!url)
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [src])
  const image = (
    <img
      src={resolved}
      alt={alt ?? ''}
      title={cover ? undefined : title}
      loading="lazy"
      onClick={
        !cover && resolved
          ? () => openImageLightbox({ src: resolved, alt: alt ?? '', title: title ?? '' })
          : undefined
      }
      onError={() => {
        setResolved(null)
        setFailed(true)
      }}
    />
  )
  if (cover)
    return (
      <span className="note-cover">
        {resolved
          ? image
          : failed && <span className="image-missing">{t('cover.unavailable')}</span>}
      </span>
    )
  if (inline) {
    if (!resolved)
      return <span className="inline-image-thumb-missing">{alt || t('images.unavailable')}</span>
    const label = title || alt || t('images.zoom')
    return (
      <button
        type="button"
        className="inline-image-thumb"
        title={label}
        aria-label={`${t('images.zoom')}: ${label}`}
        onClick={() => openImageLightbox({ src: resolved, alt: alt ?? '', title: title ?? '' })}
      >
        <img
          src={resolved}
          alt={alt ?? ''}
          className="inline-image-thumb-img"
          loading="lazy"
          onError={() => {
            setResolved(null)
            setFailed(true)
          }}
        />
      </button>
    )
  }
  return resolved ? (
    title ? (
      <span className="image-figure">
        {image}
        <span className="image-caption">{title}</span>
      </span>
    ) : (
      image
    )
  ) : (
    <span className="image-missing">{alt || t('images.unavailable')}</span>
  )
}

const MarkdownContext = createContext({})
function Link({ children, href, title }) {
  const { onOpenWiki, notes } = useContext(MarkdownContext)
  if (href?.startsWith('#sloth-note/')) {
    const target = decodeURIComponent(href.slice(12))
    const exists = findNote(notes ?? [], target)
    return (
      <a
        href={href}
        className={`wiki-link${exists ? '' : ' missing'}`}
        title={target}
        onClick={(event) => {
          event.preventDefault()
          onOpenWiki?.(target)
        }}
      >
        {children}
      </a>
    )
  }
  return (
    <a
      href={href}
      title={title}
      target={href?.startsWith('#') ? undefined : '_blank'}
      rel="noopener noreferrer"
    >
      {children}
    </a>
  )
}
/** The whitespace between tags in the HTML would add a space after the task checkbox. */
function dropLeadingSpace(children) {
  const parts = React.Children.toArray(children)
  const text = parts.findIndex((part) => typeof part === 'string' && part.trim())
  if (text < 0) return parts
  parts[text] = parts[text].trimStart()
  return parts.filter((part, index) => index >= text || typeof part !== 'string')
}
/** Replaces the dates of a task (`📅 AAAA-MM-DD`…) in its text with date badges. */
function withDateBadge(children, options) {
  return React.Children.toArray(children).flatMap((part, index) => {
    if (typeof part === 'string') {
      const stamps = taskDates(part)
      if (!stamps.length) return [part]
      const result = []
      let at = 0
      for (const stamp of stamps) {
        const end = stamp.index + stamp.length
        result.push(
          part.slice(at, stamp.index),
          <TaskDateBadge
            key={`task-date-${index}-${stamp.index}`}
            text={part.slice(stamp.index, end)}
            {...options}
          />,
        )
        at = end
      }
      return [...result, part.slice(at)]
    }
    // A loose list wraps the text in a paragraph; a nested list belongs to the subtasks.
    const tag = React.isValidElement(part) ? (part.props.node?.tagName ?? part.type) : null
    return [
      tag === 'p'
        ? React.cloneElement(part, {}, withDateBadge(part.props.children, options))
        : part,
    ]
  })
}
function ListItem({ children, className, node, style }) {
  const { text, onChange, tasks } = useContext(MarkdownContext)
  const task = tasks.get(node.position.start.line)
  const checked = task?.done ?? false
  const applyNextStatus = (nextStatus) => {
    if (!task || !onChange || task.progress) return
    const { body: next } = applyTaskStatusChange(text, task.mark, nextStatus, {
      moveCompleted: taskSettings.moveCompleted,
      language: currentLanguage(),
    })
    onChange(next)
  }
  const toggle = () => applyNextStatus(checked ? 'todo' : 'done')
  const openMenu =
    task && onChange
      ? (x, y, element, dateKind) =>
          openTaskMenu({
            x,
            y,
            current: task.status,
            statuses: !task.progress,
            dateKind,
            dates: {
              text: task.text,
              onChange: (kind, iso) => {
                const next = setTaskDate(text, task.mark, kind, iso)
                if (next !== text) onChange(next)
              },
            },
            restoreFocus: () => element.querySelector('.task-checkbox')?.focus(),
            onUnarchive: task.archived ? () => onChange(unarchiveTask(text, task.mark)) : undefined,
            onSelect: applyNextStatus,
          })
      : undefined
  const dateOptions = {
    closed: checked || task?.status === 'canceled',
    onEdit:
      openMenu &&
      ((kind, element) => {
        const box = element.getBoundingClientRect()
        openMenu(box.left, box.bottom + 4, element.closest('li'), kind)
      }),
  }
  return (
    <li
      className={task ? 'task-list-item' : className}
      data-status={task?.status}
      style={style}
      data-source-line={node.position.start.line}
      data-task-menu={openMenu ? '' : undefined}
      {...taskMenuProps(openMenu)}
    >
      {task && (
        <input
          type="checkbox"
          className="task-checkbox"
          checked={checked}
          ref={(input) => {
            if (input) input.indeterminate = task.partial
          }}
          aria-checked={task.partial ? 'mixed' : checked}
          disabled={!onChange || Boolean(task.progress)}
          aria-label={t(checked ? 'task.complete' : 'task.open')}
          onChange={toggle}
        />
      )}
      <InlineImageContext.Provider value={true}>
        {task ? withDateBadge(dropLeadingSpace(children), dateOptions) : children}
      </InlineImageContext.Provider>
      {task?.progress && <ProgressBadge {...task.progress} />}
    </li>
  )
}
function InlineCode({ children, className }) {
  const { onCopy } = useContext(MarkdownContext)
  // Fenced code is rendered by CodeBlock from the original child props.
  if (className) return <code className={className}>{children}</code>
  return (
    <span className="inline-code-wrap">
      <code>{children}</code>
      <button
        type="button"
        className="copy-inline-code"
        aria-label={t('code.copy')}
        title={t('code.copy')}
        onClick={() => onCopy?.(String(children))}
      >
        <Copy size={12} aria-hidden="true" />
      </button>
    </span>
  )
}
function CodeBlock({ children, node }) {
  const { onCopy, wrapLines = true } = useContext(MarkdownContext)
  const [wrap, setWrap] = useState(wrapLines)
  useEffect(() => setWrap(wrapLines), [wrapLines])
  const [folded, setFolded] = useState(false)
  const child = React.Children.toArray(children)[0]
  const source = String(child?.props?.children ?? '').replace(/\n$/, '')
  const language = child?.props?.className?.replace('language-', '') ?? ''
  const label = codeLanguageName(language)
  return (
    <div
      className="code-block"
      data-colored={child?.props?.style?.color ? 'true' : undefined}
      data-scroll={!wrap || undefined}
      style={child?.props?.style}
      data-source-line={node.position.start.line}
    >
      <div className="code-block-tools">
        <button
          type="button"
          className="copy-code code-wrap-toggle"
          aria-label={t(folded ? 'code.expand' : 'code.collapse')}
          aria-expanded={!folded}
          onClick={() => setFolded(!folded)}
        >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="copy-code code-wrap-toggle"
          aria-label={t('code.wrap')}
          title={t('code.wrap')}
          aria-pressed={wrap}
          onClick={() => setWrap(!wrap)}
        >
          <WrapText size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="copy-code"
          aria-label={`${t('code.copy')}${label ? ` ${label}` : ''}`}
          onClick={() => onCopy?.(source)}
        >
          <Copy size={14} aria-hidden="true" />
          <span>{label || t('code.copy')}</span>
        </button>
      </div>
      <pre>
        <code>
          {highlightedCode(
            codeTokens(folded ? `${source.split('\n')[0]}…` : source, language),
            isCssLanguage(language),
            onCopy,
          )}
        </code>
      </pre>
    </div>
  )
}
const SectionContext = createContext(null)
function Section({ node, children, className, ...props }) {
  const { folds } = useContext(MarkdownContext)
  if (!className?.includes('md-section'))
    return (
      <section className={className} {...props}>
        {children}
      </section>
    )
  const parts = node.children.filter((child) => child.type === 'element')
  const line = parts[0]?.position?.start.line
  const collapsed = Boolean(folds?.has(line))
  return (
    <section className={className} data-collapsed={collapsed ? '' : undefined} {...props}>
      <SectionContext.Provider value={{ line, collapsed, hasContent: parts.length > 1 }}>
        {children}
      </SectionContext.Provider>
    </section>
  )
}
function ProgressBadge({ done, total, doing = 0, waiting = 0 }) {
  const share = progressShares(done, total, doing, waiting)
  return (
    <span
      className="section-progress"
      data-complete={done === total ? '' : undefined}
      role="img"
      aria-label={progressLabel(done, total, doing, waiting)}
    >
      <span className="section-progress-bar" aria-hidden="true">
        <span className="section-progress-done" style={{ width: `${share.done}%` }} />
        <span className="section-progress-doing" style={{ width: `${share.doing}%` }} />
        <span className="section-progress-waiting" style={{ width: `${share.waiting}%` }} />
      </span>
      <span className="section-progress-count" data-count={`${done}/${total}`} />
    </span>
  )
}
function SectionChecklist({ line, checklist }) {
  const { text, notes, onChange } = useContext(MarkdownContext)
  const { done, total, partial, title } = checklist
  return (
    <span className="section-checklist">
      <input
        type="checkbox"
        className="task-checkbox section-checkbox"
        checked={done === total}
        ref={(input) => {
          if (input) input.indeterminate = partial
        }}
        aria-checked={partial ? 'mixed' : done === total}
        aria-label={t('task.sectionToggle', { title })}
        title={t(done === total ? 'task.sectionClear' : 'task.sectionComplete', { title })}
        onChange={(event) =>
          onChange(applyChanges(text, sectionTaskChanges(text, line, event.target.checked, notes)))
        }
      />
    </span>
  )
}
function Heading({ node, children, ...props }) {
  const Tag = node.tagName
  const section = useContext(SectionContext)
  const { onToggleFold, progress, checklists, onChange } = useContext(MarkdownContext)
  const tasks = section && progress.get(section.line)
  return (
    <Tag {...props} data-source-line={node.position?.start.line}>
      {section?.hasContent && onToggleFold && (
        <button
          type="button"
          className="fold-toggle"
          aria-expanded={!section.collapsed}
          aria-label={t(section.collapsed ? 'fold.expand' : 'fold.collapse')}
          onClick={() => onToggleFold(section.line)}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      )}
      {onChange && checklists.get(section?.line) && (
        <SectionChecklist line={section.line} checklist={checklists.get(section.line)} />
      )}
      <InlineImageContext.Provider value={true}>{children}</InlineImageContext.Provider>
      {tasks && <ProgressBadge {...tasks} />}
    </Tag>
  )
}
function TitleHeading({ node, children, ...props }) {
  return (
    <h1 {...props} data-source-line={node.position?.start.line}>
      <InlineImageContext.Provider value={true}>{children}</InlineImageContext.Provider>
    </h1>
  )
}
function hastText(node) {
  if (!node) return ''
  if (node.type === 'text') return node.value || ''
  if (Array.isArray(node.children)) return node.children.map(hastText).join('')
  return ''
}

function TableCards({ headers, rows }) {
  return (
    <div className="mobile-table-cards">
      {rows.map((cells, rowIndex) => (
        <article className="mobile-table-card" key={rowIndex}>
          <h4 className="mobile-table-card-title">{cells[0] || '—'}</h4>
          {cells.length > 1 && (
            <dl className="mobile-table-card-fields">
              {cells.slice(1).map((value, colIndex) => (
                <div className="mobile-table-card-field" key={colIndex}>
                  <dt>{headers[colIndex + 1] || ''}</dt>
                  <dd>{value || '—'}</dd>
                </div>
              ))}
            </dl>
          )}
        </article>
      ))}
    </div>
  )
}

// A table that scrolls inside its own box must be reachable by keyboard and assistive tech.
function Table({ node, children, ...props }) {
  const { focusableTables } = useContext(MarkdownContext)
  const [view, setView] = useState('table')
  const [fullscreen, setFullscreen] = useState(false)
  const [loupeRow, setLoupeRow] = useState(null)
  const loupeTimer = React.useRef(null)
  const loupeStart = React.useRef(null)
  if (!focusableTables) return <table {...props}>{children}</table>
  const thead = node.children.find((part) => part.tagName === 'thead')
  const tbody = node.children.find((part) => part.tagName === 'tbody')
  const headRow = (thead?.children ?? []).find((el) => el.tagName === 'tr')
  const headerCells = (headRow?.children ?? [])
    .filter((el) => el.tagName === 'th' || el.tagName === 'td')
    .map(hastText)
  const bodyRows = (tbody?.children ?? [])
    .filter((el) => el.tagName === 'tr')
    .map((tr) =>
      (tr.children ?? []).filter((el) => el.tagName === 'td' || el.tagName === 'th').map(hastText),
    )
  const totalRows = (headRow ? 1 : 0) + bodyRows.length
  const cols = headerCells.length || (bodyRows[0]?.length ?? 0)
  const clearLoupeTimer = () => {
    if (loupeTimer.current) {
      clearTimeout(loupeTimer.current)
      loupeTimer.current = null
    }
    loupeStart.current = null
  }
  const meta = t('mobile.tableMeta', { rows: bodyRows.length, cols })
  const tableEl = (
    <div
      className="mobile-table-wrap"
      data-wide={cols >= 4 ? '' : undefined}
      onPointerDown={(event) => {
        if (!event.isPrimary) return
        const tr = event.target.closest('tbody tr')
        if (!tr) return
        const rows = [...tr.parentElement.children]
        const index = rows.indexOf(tr)
        if (index < 0 || !bodyRows[index]) return
        loupeStart.current = { x: event.clientX, y: event.clientY }
        loupeTimer.current = setTimeout(() => {
          loupeTimer.current = null
          triggerHaptic('threshold')
          setLoupeRow(index)
        }, 480)
      }}
      onPointerMove={(event) => {
        if (!loupeStart.current) return
        if (
          Math.abs(event.clientX - loupeStart.current.x) > 10 ||
          Math.abs(event.clientY - loupeStart.current.y) > 10
        )
          clearLoupeTimer()
      }}
      onPointerUp={clearLoupeTimer}
      onPointerCancel={clearLoupeTimer}
    >
      <table {...props} tabIndex={0} aria-label={t('mobile.tableLabel', { rows: totalRows })}>
        {children}
      </table>
    </div>
  )
  const content = view === 'cards' ? <TableCards headers={headerCells} rows={bodyRows} /> : tableEl
  return (
    <div className="mobile-table-block">
      <div className="mobile-table-bar">
        <span className="mobile-table-meta">{meta}</span>
        <div className="mobile-table-actions">
          <button
            type="button"
            className="mobile-table-btn"
            onClick={() => setView((current) => (current === 'cards' ? 'table' : 'cards'))}
          >
            {t(view === 'cards' ? 'mobile.viewTable' : 'mobile.viewCards')}
          </button>
          <button type="button" className="mobile-table-btn" onClick={() => setFullscreen(true)}>
            {t('mobile.fullscreen')}
          </button>
        </div>
      </div>
      {content}
      {fullscreen && (
        <div
          className="mobile-table-fullscreen"
          role="dialog"
          aria-modal="true"
          aria-label={meta}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              setFullscreen(false)
            }
          }}
        >
          <div className="mobile-table-fullscreen-bar">
            <button
              type="button"
              className="mobile-table-btn"
              onClick={() => setFullscreen(false)}
              autoFocus
            >
              {t('mobile.back')}
            </button>
            <span className="mobile-table-meta">{meta}</span>
            <button
              type="button"
              className="mobile-table-btn"
              onClick={() => setView((current) => (current === 'cards' ? 'table' : 'cards'))}
            >
              {t(view === 'cards' ? 'mobile.viewTable' : 'mobile.viewCards')}
            </button>
          </div>
          <div className="mobile-table-fullscreen-body">{content}</div>
        </div>
      )}
      {loupeRow !== null && bodyRows[loupeRow] && (
        <div
          className="mobile-table-loupe"
          role="dialog"
          aria-modal="true"
          aria-label={t('mobile.tableLoupe')}
          onClick={(event) => {
            if (event.target === event.currentTarget) setLoupeRow(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              setLoupeRow(null)
            }
          }}
        >
          <div className="mobile-table-loupe-card">
            <div className="mobile-table-fullscreen-bar">
              <span className="mobile-table-meta">{t('mobile.tableLoupe')}</span>
              <button
                type="button"
                className="mobile-table-btn"
                onClick={() => setLoupeRow(null)}
                autoFocus
              >
                {t('dialog.close')}
              </button>
            </div>
            <TableCards headers={headerCells} rows={[bodyRows[loupeRow]]} />
          </div>
        </div>
      )}
    </div>
  )
}
function MarkdownDiv({ children, className, 'data-note-tabs': isTabs, ...props }) {
  const [activeIndex, setActiveIndex] = useState(0)
  if (!isTabs) {
    return (
      <div className={className} {...props}>
        {children}
      </div>
    )
  }
  const panels = React.Children.toArray(children).filter(
    (child) => React.isValidElement(child) && child.props?.['data-tab-label'],
  )
  const current = Math.min(activeIndex, Math.max(0, panels.length - 1))
  return (
    <div className="markdown-tabs" data-note-tabs="true">
      <div className="markdown-tabs-bar" role="tablist">
        {panels.map((panel, index) => (
          <button
            key={`${panel.props['data-tab-label']}-${index}`}
            type="button"
            role="tab"
            className="markdown-tab-btn"
            aria-selected={current === index}
            onClick={() => setActiveIndex(index)}
          >
            {panel.props['data-tab-label']}
          </button>
        ))}
      </div>
      <div className="markdown-tabs-content" role="tabpanel">
        {panels[current]}
      </div>
    </div>
  )
}

const components = {
  div: MarkdownDiv,
  table: Table,
  p: Paragraph,
  img: Image,
  a: Link,
  li: ListItem,
  input: () => null,
  pre: CodeBlock,
  code: InlineCode,
  section: Section,
  h1: TitleHeading,
  h2: Heading,
  h3: Heading,
  h4: Heading,
  h5: Heading,
  h6: Heading,
}
export function Markdown({
  text,
  fullBody,
  modifiedAt,
  createdAt,
  onCopy,
  onChange,
  onOpenWiki,
  notes,
  folds,
  onToggleFold,
  focusableTables,
  wrapLines = true,
  wrapPage = wrapLines,
}) {
  const variableContext = useMemo(
    () => ({ body: fullBody ?? text, modifiedAt, createdAt }),
    [fullBody, text, modifiedAt, createdAt],
  )
  const coverOffset = useMemo(() => noteCover(text)?.position.start.offset, [text])
  const tasks = useMemo(
    () => new Map(resolvedTasks(text, notes).map((task) => [task.line, task])),
    [text, notes],
  )
  const checklists = useMemo(() => sectionChecklists(text, [...tasks.values()]), [text, tasks])
  const progress = useMemo(
    () => sectionProgress(text, [...tasks.values()], folds, notes),
    [text, tasks, folds, notes],
  )
  return (
    <MarkdownContext.Provider
      value={{
        text,
        coverOffset,
        focusableTables,
        wrapLines,
        onCopy,
        onChange,
        onOpenWiki,
        notes,
        folds,
        onToggleFold,
        progress,
        tasks,
        checklists,
      }}
    >
      <article className="markdown" data-no-wrap={!wrapPage || undefined}>
        <ReactMarkdown
          remarkPlugins={[
            remarkColumns,
            remarkAccordions,
            remarkNoteTabs,
            remarkGfm,
            remarkCallouts,
            remarkDocumentColors,
            remarkWikiLinks,
            remarkPartialTasks,
            remarkTags,
            [remarkVariables, variableContext],
            remarkSections,
            remarkSourceLayout,
          ]}
          urlTransform={(url, key) =>
            key === 'src' && /^data:image\/(png|jpeg|gif|webp|avif|bmp);base64,/i.test(url)
              ? url
              : defaultUrlTransform(url)
          }
          components={components}
        >
          {text}
        </ReactMarkdown>
      </article>
    </MarkdownContext.Provider>
  )
}
