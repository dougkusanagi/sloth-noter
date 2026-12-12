import { useEffect, useMemo, useState, useDeferredValue } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  FileText,
  Layers3,
  LayoutDashboard,
  PanelsTopLeft,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { Modal } from './dialogs.jsx'
import { t, currentLanguage } from '../i18n.js'
import { displayName } from '../note-title.js'
import { noteTasks } from '../tasks.js'
import {
  captureSpace,
  validSpace,
  sectionsOf,
  blockLink,
  resolveBlock,
  ideas,
  changedLines,
  fold,
  recallWords,
} from '../desk.js'

const tools = {
  desk: BookOpen,
  spaces: PanelsTopLeft,
  blocks: Layers3,
  ideas: Search,
  study: RotateCcw,
  timeline: Clock3,
}
const d = (id, vars) => t('desk.' + id, vars)
const date = (value) =>
  value
    ? new Date(value).toLocaleString(currentLanguage(), {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

function Resume({ active, data, onJump, positions, mode, bookmarks }) {
  const tasks = active
    ? noteTasks(active.body)
        .filter((task) => !task.done && task.status !== 'canceled')
        .slice(0, 4)
    : []
  const recent = data.notes
    .filter((n) => n.id !== active?.id && !n.completedAt)
    .sort((a, b) => (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0))
    .slice(0, 6)
  const position = (note) => {
    const saved = positions.get(note.id + ':visual')
    const bookmark = bookmarks[note.id]
    return Math.min(
      note.body.length,
      bookmark?.revision === note.revision && bookmark?.offset != null
        ? bookmark.offset
        : (saved?.anchor?.from ?? saved?.selection?.head ?? 0),
    )
  }
  const here = active && sectionsOf(active).findLast((s) => s.offset <= position(active))
  return (
    <>
      {active && (
        <button
          className="desk-current"
          onClick={() => onJump(active.id, mode === 'source' ? null : position(active))}
        >
          <span className="desk-eyebrow">
            <BookOpen size={14} />
            {d('continue')}
          </span>
          <strong>{displayName(active.name)}</strong>
          <span>{here?.depth > 1 ? here.title : date(active.modifiedAt)}</span>
          <ArrowUpRight size={20} />
        </button>
      )}
      {active && (
        <>
          <h3>{d('pending')}</h3>
          {!tasks.length && <p>{d('noTasks')}</p>}
          {tasks.map((task) => (
            <button
              className="desk-row"
              key={task.offset}
              onClick={() => onJump(active.id, task.offset)}
            >
              <span className="desk-dot" />
              <span>{task.text}</span>
              <ChevronRight size={15} />
            </button>
          ))}
        </>
      )}
      {recent.length > 0 && <h3>{d('recent')}</h3>}
      {recent.map((note) => (
        <button className="desk-row" key={note.id} onClick={() => onJump(note.id, position(note))}>
          <FileText size={16} />
          <span>{displayName(note.name)}</span>
          <small>{date(note.modifiedAt)}</small>
        </button>
      ))}
    </>
  )
}

function Spaces({ data, splitId, sidebarVisible, mode, updatePrefs, onLoad, locked }) {
  const [name, setName] = useState('')
  const spaces = Array.isArray(data.preferences.spaces)
    ? data.preferences.spaces.filter(validSpace)
    : []
  const duplicate = spaces.some((s) => fold(s.name) === fold(name.trim()))
  const save = (next) => updatePrefs({ spaces: next })
  const notes = new Map(data.notes.map((note) => [note.id, displayName(note.name)]))
  return (
    <>
      <p>{d('spaceHelp')}</p>
      <form
        className="desk-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || duplicate || !data.activeId || locked) return
          save([...spaces, captureSpace(data, name, splitId, sidebarVisible, mode)])
          setName('')
        }}
      >
        <input
          aria-label={d('name')}
          placeholder={d('name')}
          value={name}
          maxLength={70}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="desk-action"
          disabled={locked || !name.trim() || duplicate || !data.activeId}
        >
          <Plus size={16} />
          {d('save')}
        </button>
      </form>
      {duplicate && <p role="alert">{d('duplicate')}</p>}
      {!data.activeId && <p>{d('noNote')}</p>}
      {!spaces.length && <p>{d('emptySpaces')}</p>}
      {spaces.map((space) => {
        const labels = space.openIds.map((id) => notes.get(id)).filter(Boolean)
        return (
          <div className="desk-pair" key={space.name}>
            <button
              className="desk-row"
              disabled={locked || !labels.length}
              onClick={() => onLoad(space)}
            >
              <PanelsTopLeft size={18} />
              <span>
                <strong>{space.name}</strong>
                <small>{labels.join(' · ') || d('missing')}</small>
              </span>
              <ChevronRight size={16} />
            </button>
            <button
              className="desk-icon"
              disabled={locked}
              aria-label={d('remove', { name: space.name })}
              onClick={() => save(spaces.filter((s) => s !== space))}
            >
              <Trash2 size={15} />
            </button>
          </div>
        )
      })}
    </>
  )
}

function Blocks({ active, data, onAppend, onCreate, locked }) {
  const notes = data.notes.filter((n) => !n.external)
  const [sourceId, setSource] = useState(notes.find((n) => n.id !== active?.id)?.id)
  const source = notes.find((n) => n.id === sourceId) ?? notes[0]
  const [selected, setSelected] = useState([])
  const sections = source
    ? sectionsOf(source).filter(
        (section) =>
          section.content &&
          blockLink(section) &&
          resolveBlock(notes, blockLink(section)) === section,
      )
    : []
  const valid = selected.length > 0 && selected.every((link) => resolveBlock(notes, link))
  const links = selected.join('\n\n')
  return (
    <>
      <p>{d('blockHelp')}</p>
      <select
        value={source?.id ?? ''}
        aria-label={d('source')}
        onChange={(e) => setSource(e.target.value)}
      >
        {notes.map((n) => (
          <option key={n.id} value={n.id}>
            {displayName(n.name)}
          </option>
        ))}
      </select>
      {!sections.length && <p>{d('noBlock')}</p>}
      {sections.map((s) => {
        const link = blockLink(s)
        const index = selected.indexOf(link)
        return (
          <button
            className="desk-row"
            key={s.offset}
            aria-pressed={index >= 0}
            onClick={() =>
              setSelected(
                index < 0 ? [...selected, link] : selected.filter((item) => item !== link),
              )
            }
          >
            <span className="desk-order">{index < 0 ? <Plus size={14} /> : index + 1}</span>
            <span>
              <strong>{s.title}</strong>
              <small>{s.content.slice(0, 100)}</small>
            </span>
          </button>
        )
      })}
      {selected.length > 0 && (
        <div className="desk-order-list" aria-label={d('ordered')}>
          {selected.map((link, i) => (
            <button
              key={link}
              onClick={() => setSelected(selected.filter((item) => item !== link))}
            >
              {i + 1} · {link.slice(3, -2)} <X size={12} />
            </button>
          ))}
        </div>
      )}
      <div className="desk-foot">
        <button
          className="desk-action"
          disabled={
            !valid ||
            locked ||
            !active ||
            active.external ||
            selected.some((link) => resolveBlock(notes, link)?.noteId === active?.id)
          }
          onClick={() => onAppend(links)}
        >
          <Layers3 size={15} />
          {d('append')}
        </button>
        <button
          className="desk-quiet"
          disabled={!valid || locked}
          onClick={() =>
            onCreate(d('routeName') + '.md', '# ' + d('routeName') + '\n\n' + links + '\n\n')
          }
        >
          <BookOpen size={16} />
          {d('route')}
        </button>
      </div>
    </>
  )
}

function Ideas({ data, onJump }) {
  const [query, setQuery] = useState('')
  const value = useDeferredValue(query)
  const results = useMemo(() => ideas(data.notes, value).slice(0, 40), [data.notes, value])
  return (
    <>
      <p>{d('ideaHelp')}</p>
      <input
        autoFocus
        type="search"
        placeholder={d('ideaExample')}
        aria-label={d('ideas')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() && !results.length && <p>{d('emptyIdeas')}</p>}
      {results.map(({ note, line, offset, matches }) => (
        <button key={note.id} className="desk-row" onClick={() => onJump(note.id, offset)}>
          <Search size={16} />
          <span>
            <strong>{displayName(note.name)}</strong>
            <small>{line.slice(0, 160)}</small>
          </span>
          <small>{matches.slice(0, 2).join(' · ')}</small>
        </button>
      ))}
    </>
  )
}

function Study({ active }) {
  const cards = sectionsOf(active).filter((s) => s.content && s.depth > 1)
  const [queue, setQueue] = useState(cards)
  const [shown, setShown] = useState(false)
  const [answer, setAnswer] = useState('')
  const current = queue[0]
  const terms = shown && answer.trim() && current ? recallWords(current.content, answer) : []
  function next(again) {
    setQueue(again ? [...queue.slice(1), current] : queue.slice(1))
    setShown(false)
    setAnswer('')
  }
  if (!cards.length) return <p>{d('noBlock')}</p>
  return (
    <>
      <p>{d('studyHelp')}</p>
      <div className="desk-card">
        <small>
          {displayName(active.name)} · {cards.length - queue.length} / {cards.length}
        </small>
        <h2>{current?.title ?? d('done')}</h2>
        {current && !shown && (
          <textarea
            aria-label={d('answer')}
            placeholder={d('answer')}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
        )}
        {shown && current && <pre>{current.content}</pre>}
        {terms.length > 0 && (
          <>
            <small>{d('recall')}</small>
            <div className="desk-terms">
              {terms.map(({ label, found }) => (
                <span key={label} data-found={found}>
                  {found && <Check size={13} />}
                  {label}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="desk-foot">
        {!current ? (
          <button className="desk-action" onClick={() => setQueue(cards)}>
            {d('repeat')}
          </button>
        ) : shown ? (
          <>
            <button className="desk-quiet" onClick={() => next(true)}>
              <RotateCcw size={15} />
              {d('again')}
            </button>
            <button className="desk-action" onClick={() => next(false)}>
              <Check size={15} />
              {d('got')}
            </button>
          </>
        ) : (
          <button className="desk-action" onClick={() => setShown(true)}>
            {d('reveal')}
          </button>
        )}
      </div>
    </>
  )
}

function Timeline({ active, history, native, onHistory, onCreate, points, locked }) {
  const [entries, setEntries] = useState([])
  const [manual, setManual] = useState(points.get(active.id) ?? [])
  const [index, setIndex] = useState(0)
  const [loaded, setLoaded] = useState(null)
  const [error, setError] = useState(false)
  const items = [...manual, ...entries]
  const current = items[index]
  useEffect(() => {
    if (!native) return
    let live = true
    history
      .list(active.id)
      .then((list) => {
        if (live) setEntries(list.reverse())
      })
      .catch(() => {
        if (live) setError(true)
      })
    return () => {
      live = false
    }
  }, [active.id, history, native])
  useEffect(() => {
    if (!current?.objeto) return
    let live = true
    setError(false)
    history
      .object(current.objeto)
      .then((text) => {
        if (live) setLoaded({ current, text })
      })
      .catch(() => {
        if (live) setError(true)
      })
    return () => {
      live = false
    }
  }, [current, history])
  const text = current?.text ?? (current === loaded?.current ? loaded?.text : null)
  const diff = text != null ? changedLines(text, active.body) : null
  return (
    <>
      <p>{d('timelineHelp')}</p>
      <div className="desk-foot">
        <button
          className="desk-action"
          onClick={() => {
            const next = [{ t: Date.now(), text: active.body }, ...manual].slice(0, 5)
            points.set(active.id, next)
            setManual(next)
            setIndex(0)
          }}
        >
          <Plus size={16} />
          {d('point')}
        </button>
        {native && (
          <button className="desk-quiet" onClick={onHistory}>
            {d('history')}
          </button>
        )}
      </div>
      <p>{d('temp')}</p>
      {error && <p role="alert">{t('history.readError')}</p>}
      {!current ? (
        <p>{d('nothing')}</p>
      ) : (
        <>
          <select
            aria-label={d('saved')}
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {items.map((item, i) => (
              <option key={i} value={i}>
                {date(item.t)} · {d(item.objeto ? 'saved' : 'manual')} · {i + 1}
              </option>
            ))}
          </select>
          {items.length > 1 && (
            <input
              type="range"
              aria-label={d('timeline')}
              min={0}
              max={items.length - 1}
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            />
          )}
          {diff &&
            (text === active.body ? (
              <p>{d('same')}</p>
            ) : (
              <>
                <div className="desk-diff">
                  <div>
                    <h3>
                      {d('past')} · L{diff.start}
                    </h3>
                    <pre>{diff.before || '—'}</pre>
                  </div>
                  <div>
                    <h3>{d('today')}</h3>
                    <pre>{diff.after || '—'}</pre>
                  </div>
                </div>
                <button
                  className="desk-quiet"
                  disabled={locked}
                  onClick={() => onCreate(active.name, text)}
                >
                  <Copy size={15} />
                  {d('copy')}
                </button>
              </>
            ))}
        </>
      )}
    </>
  )
}

const pages = {
  desk: Resume,
  spaces: Spaces,
  blocks: Blocks,
  ideas: Ideas,
  study: Study,
  timeline: Timeline,
}
export function Desk(props) {
  const { tool, onTool, onClose, active } = props
  const Page = pages[tool]
  const [expanded, setExpanded] = useState(tool !== 'desk')
  return (
    <Modal
      className="desk"
      label={d('title')}
      backdropClose={onClose}
      onEscape={onClose}
      focusables={(el) => [...el.querySelectorAll('button:enabled,input:enabled,select:enabled')]}
    >
      <header>
        <LayoutDashboard size={18} />
        <strong>{d(tool === 'desk' ? 'title' : tool)}</strong>
        <button
          className="desk-quiet"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {d('tools')}
        </button>
        <button className="desk-icon" aria-label={t('dialog.close')} onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <div className="desk-layout" data-compact={!expanded || undefined}>
        {expanded && (
          <nav>
            {Object.entries(tools).map(([id, Icon]) => (
              <button
                type="button"
                key={id}
                data-tool={id}
                autoFocus={id === tool}
                aria-current={id === tool ? 'page' : undefined}
                onClick={() => onTool(id)}
              >
                <Icon size={16} />
                {d(id)}
              </button>
            ))}
          </nav>
        )}
        <section key={tool} className="desk-page">
          {tool === 'desk' && <p>{d('resumeHint')}</p>}
          {!active && ['study', 'timeline'].includes(tool) ? (
            <p>{d('noNote')}</p>
          ) : (
            <Page key={active?.id} {...props} />
          )}
        </section>
      </div>
    </Modal>
  )
}
