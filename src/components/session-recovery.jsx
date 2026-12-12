import { Component, createRef, useState } from 'react'
import { t, setLanguage } from '../i18n.js'
import { displayName } from '../note-title.js'
import { WindowControls, isMac } from './window-controls.jsx'
import { ShieldCheck, FileCode2 } from 'lucide-react'
import { useTheme } from '../hooks/use-theme.js'

const key = 'sloth:session-running'
export function markRunning() {
  try {
    localStorage.setItem(key, '1')
  } catch {
    /* A blocked store must not prevent opening notes. */
  }
}
export function clearSession() {
  try {
    localStorage.removeItem(key)
  } catch {
    /* Storage may be unavailable. */
  }
}
function wasInterrupted() {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

// Do not mount the editor, extensions or sync until the user chooses how to continue.
function SafeStart({ data, onStart, native }) {
  useTheme(data.preferences.theme)
  setLanguage(data.preferences.language)
  const last = data.notes.find((n) => n.id === data.activeId)
  const [selected, select] = useState(last?.id ?? data.notes[0]?.id)
  const note = data.notes.find((n) => n.id === selected)
  return (
    <main className="safe-start">
      {native && (
        <div className="safe-controls">
          <WindowControls mac={isMac()} />
        </div>
      )}
      <section>
        <ShieldCheck size={28} />
        <h1>{t('desk.safe')}</h1>
        <p>{t('desk.safeInfo')}</p>
        {note && (
          <>
            <select
              aria-label={t('menu.notes')}
              value={selected}
              onChange={(e) => select(e.target.value)}
            >
              {data.notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {displayName(n.name)}
                </option>
              ))}
            </select>
            <textarea readOnly aria-label="Markdown" value={note.body} />
            <button className="desk-action" onClick={() => onStart(note.id)}>
              <FileCode2 size={16} />
              {t('desk.plain')}
            </button>
          </>
        )}
        <button className="desk-quiet" onClick={() => onStart(null)}>
          {t('desk.normal')}
        </button>
      </section>
    </main>
  )
}

export class SessionRecovery extends Component {
  recoveryStore = createRef()
  state = { recover: wasInterrupted(), source: null }
  resume = (source) => {
    const document = this.recoveryStore.current?.current ?? this.props.loaded.document
    this.setState({ source, recover: false, document })
  }
  static getDerivedStateFromError() {
    return { recover: true }
  }
  render() {
    const { loaded, Workspace, persistence } = this.props
    if (this.state.recover)
      return (
        <SafeStart
          data={this.recoveryStore.current?.current ?? loaded.document}
          native={Boolean(persistence.invoke)}
          onStart={this.resume}
        />
      )
    const { source, document = loaded.document } = this.state
    return (
      <Workspace
        recoveryStore={this.recoveryStore}
        persistence={persistence}
        loaded={
          source
            ? {
                ...loaded,
                document: {
                  ...document,
                  activeId: source,
                  openIds: [...new Set([...document.openIds, source])],
                },
              }
            : { ...loaded, document }
        }
        safeSource={source}
      />
    )
  }
}
