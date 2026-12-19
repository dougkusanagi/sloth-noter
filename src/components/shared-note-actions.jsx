import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n.js'
import { displayName } from '../note-title.js'
import { Markdown } from '../markdown.jsx'

export function sharedError(error) {
  switch (error?.code) {
    case 'missing_image':
    case 'shared_note_exists':
    case 'offline':
    case 'forbidden':
    case 'unauthorized':
      return t('spaces.error.' + error.code)
    default:
      return t('spaces.error.failed')
  }
}

export function MoveToSpaceDialog({ note, sync, onClose, onMoved }) {
  const dialog = useRef(null)
  const syncAtOpen = useRef(sync)
  const submitting = useRef(false)
  const [spaces, setSpaces] = useState(null)
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    const initial = syncAtOpen.current
    const client = initial.spacesClient()
    let active = true
    if (client && initial.accountKeys()) {
      client.listSpaces().then(
        (items) => {
          if (active) setSpaces(items.filter(({ role }) => role === 'owner' || role === 'editor'))
        },
        (cause) => {
          if (!active) return
          setSpaces([])
          setError(sharedError(cause))
        },
      )
    } else {
      setSpaces([])
      setError(t(client ? 'spaces.activate.hint' : 'spaces.requireAccount'))
    }
    return () => {
      active = false
    }
  }, [])

  async function move(event) {
    event.preventDefault()
    const space = spaces?.find(({ id }) => id === selected)
    if (!space || submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await sync.publishSharedNote(space.id, note)
      if (!onMoved(note, space)) setError(t('spaces.moveChanged'))
    } catch (cause) {
      setError(sharedError(cause))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="ai-preview space-move-dialog"
      aria-label={t('spaces.moveNote')}
      onCancel={(event) => {
        event.preventDefault()
        if (!submitting.current) onClose()
      }}
    >
      <form onSubmit={move}>
        <h2>{t('spaces.moveNote')}</h2>
        <p>{t('spaces.moveHint', { name: displayName(note.name) })}</p>
        {spaces === null && <p role="status">{t('spaces.loadingNotes')}</p>}
        {error && <p role="alert">{error}</p>}
        {spaces?.length === 0 && !error && <p>{t('spaces.noWritable')}</p>}
        {spaces?.length > 0 && (
          <label>
            {t('settings.spaces')}{' '}
            <select
              className="spaces-input"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              disabled={busy}
              required
            >
              <option value="">{t('spaces.selectDestination')}</option>
              {spaces.map((space) => (
                <option key={space.id} value={space.id}>
                  {space.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <footer>
          <button type="button" className="button" disabled={busy} onClick={onClose}>
            {t('spaces.close')}
          </button>
          {spaces?.length > 0 && (
            <button className="button primary" disabled={busy || !selected}>
              {t(busy ? 'spaces.moving' : 'spaces.moveNote')}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  )
}

export function SharedNotes({ sync, spaceId }) {
  const [notes, setNotes] = useState(null)
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function load() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    setNote(null)
    try {
      setNotes(await sync.listSharedNotes(spaceId))
    } catch (cause) {
      setError(sharedError(cause))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <div className="spaces-subsection shared-notes">
      <h5 className="spaces-subsection-title">{t('spaces.sharedNotes')}</h5>
      <button type="button" className="button" disabled={busy} onClick={load}>
        {t(notes === null ? 'spaces.showNotes' : 'spaces.refresh')}
      </button>
      {busy && <p role="status">{t('spaces.loadingNotes')}</p>}
      {error && <p role="alert">{error}</p>}
      {notes?.length === 0 && <p>{t('spaces.noNotes')}</p>}
      {notes?.length > 0 && (
        <ul className="spaces-list">
          {notes.map(({ id, name }) => (
            <li key={id}>
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => setNote({ id, name })}
              >
                {displayName(name)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && (
        <SharedNoteDialog
          title={displayName(note.name)}
          load={() => sync.readSharedNote(spaceId, note.id)}
          onClose={() => setNote(null)}
        />
      )}
    </div>
  )
}

export function SharedNoteDialog({ title, load, onClose }) {
  const dialog = useRef(null)
  const loadAtOpen = useRef(load)
  const [result, setResult] = useState(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    let active = true
    loadAtOpen.current().then(
      (note) => {
        if (active) setResult({ note })
      },
      (cause) => {
        if (active) setResult({ error: sharedError(cause) })
      },
    )
    return () => {
      active = false
      element.close()
    }
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      className="shared-sidebar-reader"
      aria-label={title}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header>
        <h2>{t('spaces.sharedNotes')}</h2>
        <button type="button" className="button" onClick={onClose}>
          {t('spaces.closeNote')}
        </button>
      </header>
      <div className="shared-reading-area" tabIndex={0}>
        {!result && <p role="status">{t('spaces.loadingNotes')}</p>}
        {result?.error && <p role="alert">{result.error}</p>}
        {result?.note && <Markdown text={result.note.body} />}
      </div>
    </dialog>,
    document.body,
  )
}
