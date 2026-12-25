import { taskIcons } from '../editor/task-icons.js'
import { DATE_KINDS } from '../editor/task-date-picker.js'
import { taskDateLabel, taskDates, taskDueState, taskStampText } from '../task-dates.js'

/**
 * All task date stamps (`📅`, `⏳`, `🛫`, `✅`, `❌`) as accessible chips in the active locale.
 * With `onEdit(kind, element)`, the dates the person sets become buttons.
 */
export function TaskDateBadge({ text, closed, onEdit }) {
  return taskDates(text).map((found) => {
    const stamp = closed ? { ...found, closed } : found
    const label = taskDateLabel(stamp)
    const state = stamp.kind === 'due' && !stamp.closed ? taskDueState(stamp.value) : undefined
    const props = {
      key: `${stamp.kind}-${stamp.index}`,
      className: 'task-date',
      'data-kind': stamp.kind,
      'data-state': state,
      title: label,
    }
    const { key, ...rest } = props
    const content = (
      <>
        {DATE_KINDS.includes(stamp.kind) && (
          <span
            className="task-menu-icon"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: taskIcons[stamp.kind] }}
          />
        )}
        <span aria-hidden="true">{taskStampText(stamp)}</span>
      </>
    )
    if (!onEdit || !DATE_KINDS.includes(stamp.kind))
      return (
        // The role lets the label be read in place of the short text.
        <time key={key} {...rest} role="img" aria-label={label} dateTime={stamp.value}>
          {content}
        </time>
      )
    return (
      <button
        key={key}
        {...rest}
        aria-label={label}
        type="button"
        aria-haspopup="dialog"
        onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onEdit(stamp.kind, event.currentTarget)
        }}
      >
        {content}
      </button>
    )
  })
}
