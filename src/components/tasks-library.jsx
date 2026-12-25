import { useMemo, useRef, useState } from 'react'
import { CalendarCheck, ChevronDown, CircleCheck, ExternalLink, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { resolvedTasks, taskHeadings, tasksProgress } from '../tasks.js'
import { progressLabel, progressShares } from '../progress-badge.js'
import { DEFAULT_TASK_FILTERS } from './library-menus.jsx'
import { isoDate, stripTaskDates, taskDates, taskDueState, taskMatches } from '../task-dates.js'
import { rescheduleTasks, taskAgenda } from '../task-agenda.js'
import { Segmented } from './controls.jsx'
import { TaskDateBadge } from './task-date-badge.jsx'
import { openTaskMenu, taskMenuProps } from '../editor/task-menu.js'
import { displayName } from '../note-title.js'
import { t } from '../i18n.js'

/** Inline Markdown reduced to its text, so a task reads cleanly in the list. */
export function plain(text) {
  return text
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => label ?? target)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, '$2')
    .replace(/(?<![\w*])[*_](.+?)[*_](?![\w*])/g, '$1')
}

/** The same done/total pill the editor draws after a heading with tasks. */
export function ProgressPill({ done, total, doing = 0, waiting = 0 }) {
  if (!total) return null
  const share = progressShares(done, total, doing, waiting)
  return (
    <span
      className="section-progress"
      role="img"
      aria-label={progressLabel(done, total, doing, waiting)}
      data-complete={done === total ? '' : undefined}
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

function TaskRow({ note, task, onToggle, onJump, onDate, showNote = false }) {
  const openDates = onDate
    ? (x, y, element, dateKind) =>
        openTaskMenu({
          x,
          y,
          statuses: false,
          dateKind,
          dates: {
            text: task.text,
            onChange: (kind, iso) => onDate(note.id, task.mark, kind, iso),
          },
          restoreFocus: () => element.querySelector?.('.task-checkbox')?.focus(),
        })
    : undefined
  return (
    <li
      className="task-row"
      data-done={task.done || undefined}
      data-status={task.status}
      style={{ '--depth': Math.min(3, Math.floor(task.depth / 2)) }}
      {...taskMenuProps(openDates)}
    >
      <input
        type="checkbox"
        className="task-checkbox"
        data-status={task.status}
        checked={task.done}
        ref={(input) => {
          if (input) input.indeterminate = task.partial
        }}
        aria-checked={task.partial ? 'mixed' : task.done}
        disabled={Boolean(task.progress)}
        aria-label={plain(task.text) || t('task.open')}
        onChange={() => onToggle(note.id, task.mark)}
      />
      <div className="task-content">
        <span className="task-text">{plain(stripTaskDates(task.text)) || '—'}</span>
        <TaskDateBadge
          text={task.text}
          closed={task.done || task.status === 'canceled'}
          onEdit={
            openDates &&
            ((kind, element) => {
              const box = element.getBoundingClientRect()
              openDates(box.left, box.bottom + 4, element.closest('.task-row'), kind)
            })
          }
        />
        {showNote && <span className="task-note-name">{displayName(note.name)}</span>}
      </div>
      <button
        type="button"
        className="task-open-note"
        aria-label={`${t('tasks.openTask')}: ${plain(task.text) || '—'}`}
        title={t('tasks.openTask')}
        onClick={() => onJump(note.id, task.offset)}
      >
        <ExternalLink size={14} aria-hidden="true" />
      </button>
    </li>
  )
}

const dueIso = (text) => taskDates(text).find((stamp) => stamp.kind === 'due')?.value ?? null

/** Whether a task passes the filters and the search of the library. */
function taskFilter({ status, due }, query) {
  const needle = query.trim()
  const matchesDue = (text) => {
    if (due === 'all') return true
    const iso = dueIso(text)
    if (!iso) return false
    const state = taskDueState(iso)
    if (due === 'overdue') return state === 'overdue'
    if (due === 'today') return state === 'today'
    if (due === 'upcoming') return state === 'soon' || state === 'future'
    return true
  }
  return (note, task) =>
    (status === 'all' || task.status === status) &&
    matchesDue(task.text) &&
    (!needle ||
      taskMatches(task.text, needle) ||
      note.name.toLocaleLowerCase().includes(needle.toLocaleLowerCase()))
}

/** The dated tasks of all notes: late, today and the next days. */
function TasksAgenda({ notes, query, status, due, onEdit, onShowAll, ...row }) {
  const today = isoDate(new Date())
  const agenda = useMemo(
    () => taskAgenda(notes, { keep: taskFilter({ status, due }, query) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the groups change with the day
    [notes, query, status, due, today],
  )
  // The undo runs later, when the open note may be another one.
  const edit = useRef(onEdit)
  edit.current = onEdit
  const reschedule = () => {
    const marks = new Map()
    for (const { note, task } of agenda.overdue)
      marks.set(note, [...(marks.get(note) ?? []), task.mark])
    const changes = [...marks].map(([note, list]) => ({
      id: note.id,
      before: note.body,
      after: rescheduleTasks(note.body, list),
    }))
    for (const { id, before, after } of changes)
      edit.current(id, (body) => (body === before ? after : body))
    toast(t('tasks.rescheduled', { count: agenda.overdue.length }), {
      id: 'tasks-rescheduled',
      action: {
        label: t('mobile.undo'),
        onClick: () => {
          let changed = false
          for (const { id, before, after } of changes)
            edit.current(id, (body) => {
              if (body !== after) changed = true
              return body === after ? before : body
            })
          if (changed) toast.info(t('mobile.taskChangedSince'))
        },
      },
    })
  }
  const groups = [
    ['overdue', 'tasks.dueOverdue'],
    ['today', 'tasks.dueToday'],
    ['upcoming', 'tasks.nextDays'],
  ].filter(([key]) => agenda[key].length)
  const hidden = [
    agenda.later && t('tasks.later', { count: agenda.later }),
    agenda.undated && t('tasks.undated', { count: agenda.undated }),
  ].filter(Boolean)
  return (
    <>
      {groups.map(([key, title]) => (
        <div className="task-group" key={key} role="group" aria-label={t(title)} data-when={key}>
          <div className="task-group-header">
            <p className="task-when">
              {t(title)} <span className="count">{agenda[key].length}</span>
            </p>
            {key === 'overdue' && onEdit && (
              <button type="button" className="task-reschedule" onClick={reschedule}>
                {t('tasks.reschedule')}
              </button>
            )}
          </div>
          <ul>
            {agenda[key].map(({ note, task }) => (
              <TaskRow
                key={`${note.id}-${task.mark}`}
                note={note}
                task={{ ...task, depth: 0 }}
                showNote
                {...row}
              />
            ))}
          </ul>
        </div>
      ))}
      {!groups.length && (
        <div className="empty-state">
          <CalendarCheck size={22} aria-hidden="true" />
          <p>{t(query ? 'library.noResults' : 'tasks.todayEmpty')}</p>
        </div>
      )}
      {hidden.length > 0 && (
        <button type="button" className="task-hidden-note" onClick={onShowAll}>
          {t('tasks.notListed', { tasks: hidden.join(' · ') })}
        </button>
      )}
    </>
  )
}

/**
 * Every task across the notes, grouped by note and then by the note's headings, each with
 * the same progress pill the note shows. Checking one edits its note; dedicated buttons
 * open the note or jump to a task. Filters come from the caller (`TaskFilterMenu`). With `view`
 * `today`, it lists the dated tasks by day instead.
 */
export function TasksLibrary({
  notes,
  query,
  filters: given,
  view = 'notes',
  onView,
  onToggle,
  onJump,
  onTrash,
  onDate,
  onEdit,
}) {
  const filters = { ...DEFAULT_TASK_FILTERS, ...given }
  const { status, due: dueFilter, sortByDue, showDone } = filters
  const [collapsed, setCollapsed] = useState(new Set())
  const groups = useMemo(() => {
    if (view === 'today') return []
    const keep = taskFilter({ status, due: dueFilter }, query)
    return notes
      .map((note) => {
        const tasks = resolvedTasks(note.body, notes)
        const filtered = tasks.filter(
          (task) => (showDone || (!task.done && task.status !== 'canceled')) && keep(note, task),
        )
        if (sortByDue) {
          filtered.sort((a, b) => {
            const da = dueIso(a.text) ?? '9999-99-99'
            const db = dueIso(b.text) ?? '9999-99-99'
            return da.localeCompare(db)
          })
        }
        // Sections follow the note's order; each counts all of its tasks, as the note does.
        const headings = taskHeadings(note.body, tasks)
        const sections = []
        for (const task of filtered) {
          // Sorting by due date reads across sections, so it keeps one flat list.
          const heading = sortByDue ? null : (headings.get(task.line) ?? null)
          let section = sections.find((item) => item.heading?.line === heading?.line)
          if (!section) {
            section = {
              heading,
              tasks: [],
              progress: tasksProgress(
                tasks.filter(
                  (item) => (headings.get(item.line)?.line ?? null) === (heading?.line ?? null),
                ),
              ),
            }
            sections.push(section)
          }
          section.tasks.push(task)
        }
        return {
          note,
          progress: tasksProgress(tasks),
          sections,
          count: filtered.length,
        }
      })
      .filter((group) => group.count)
  }, [notes, query, view, showDone, status, dueFilter, sortByDue])
  return (
    <section className="tasks-library" aria-label={t('tasks.title')}>
      <Segmented
        name="tasks-view"
        label={t('tasks.view')}
        options={[
          { id: 'notes', text: t('tasks.byNote') },
          { id: 'today', text: t('tasks.dueToday') },
        ]}
        value={view}
        onChange={onView}
      />
      {view === 'today' ? (
        <TasksAgenda
          notes={notes}
          query={query}
          status={status}
          due={dueFilter}
          onEdit={onEdit}
          onShowAll={() => onView('notes')}
          onToggle={onToggle}
          onJump={onJump}
          onDate={onDate}
        />
      ) : groups.length ? (
        groups.map(({ note, progress, sections }) => (
          <div className="task-group" key={note.id} role="group" aria-label={note.name}>
            <div className="task-group-header">
              <button
                type="button"
                className="task-group-title"
                aria-expanded={!collapsed.has(note.id)}
                aria-controls={`tasks-${note.id}`}
                onClick={() =>
                  setCollapsed((previous) => {
                    const next = new Set(previous)
                    if (next.has(note.id)) next.delete(note.id)
                    else next.add(note.id)
                    return next
                  })
                }
              >
                <ChevronDown size={14} aria-hidden="true" />
                <span>{displayName(note.name)}</span>
              </button>
              <ProgressPill {...progress} />
              {onTrash && (
                <button
                  type="button"
                  className="library-remove"
                  title={t('menu.trashMove')}
                  aria-label={t('desk.trash', { name: displayName(note.name) })}
                  onClick={() => onTrash(note.id)}
                >
                  <Trash2 size={15} />
                </button>
              )}
              <button
                type="button"
                className="task-open-note"
                aria-label={`${t('tasks.openNote')}: ${displayName(note.name)}`}
                title={t('tasks.openNote')}
                onClick={() => onJump(note.id, null)}
              >
                <ExternalLink size={14} aria-hidden="true" />
              </button>
            </div>
            <div id={`tasks-${note.id}`} hidden={collapsed.has(note.id)}>
              {sections.map(({ heading, tasks, progress: sectionProgress }) => (
                <div className="task-section" key={heading?.line ?? 0}>
                  {heading && (
                    <p className="task-section-title">
                      <span>{plain(heading.title) || '—'}</span>
                      <ProgressPill {...sectionProgress} />
                    </p>
                  )}
                  <ul>
                    {tasks.map((task) => (
                      <TaskRow
                        key={task.mark}
                        note={note}
                        task={task}
                        onToggle={onToggle}
                        onJump={onJump}
                        onDate={onDate}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ))
      ) : (
        <div className="empty-state">
          <CircleCheck size={22} aria-hidden="true" />
          <p>{query ? t('library.noResults') : t('tasks.empty')}</p>
        </div>
      )}
    </section>
  )
}
