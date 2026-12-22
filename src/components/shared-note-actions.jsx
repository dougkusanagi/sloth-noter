import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from './dialogs.jsx'
import { t } from '../i18n.js'
import { displayName } from '../note-title.js'
import { FileSymlink, LockKeyhole, RefreshCw, UsersRound } from 'lucide-react'
import { sharedDisplay, sharedSource } from '../sync/shared-notes.js'

export function sharedError(error) {
  switch (error?.code) {
    case 'conflict':
    case 'missing_image':
    case 'shared_note_exists':
    case 'offline':
    case 'forbidden':
    case 'noKeys':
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

export function SharedNotes({ sync, space, onOpen }) {
  const [notes, setNotes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function load() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      setNotes(await sync.listSharedNotes(space.id))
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
                disabled={busy || !name}
                onClick={() => onOpen(space, { id, name })}
              >
                <FileSymlink size={15} aria-hidden="true" />
                {name ? displayName(name) : t('shared.unreadable')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Recheck access on each open. Discard late responses when switching notes.
// Editors write straight into the note; each pause saves against the revision they
// started from, so a concurrent change stops the autosave instead of overwriting it.
const SAVE_DELAY = 800

export function SharedNoteContent({ sync, spaceId, id, children, onClose, onCopy }) {
  const key = sync.sharedDraftKey(spaceId, id)
  const drafts = sync.sharedDrafts
  const [draft, setDraft] = useState(() => drafts.get(key))
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const conflict = Boolean(draft?.conflict)
  const [message, setMessage] = useState('')
  const [discard, setDiscard] = useState(false)
  const [permissions, setPermissions] = useState(false)
  const [attempt, retry] = useState(0)
  const [result, setResult] = useState(null)
  const syncRef = useRef(sync)
  syncRef.current = sync
  const mounted = useRef(true)
  function changeDraft(next) {
    if (next) drafts.set(key, next)
    else drafts.delete(key)
    if (mounted.current) setDraft(next)
  }
  function reload() {
    changeDraft(null)
    setMessage('')
    retry((n) => n + 1)
  }
  // The draft store is the source of truth: a save finished after reopening the note is
  // not repeated by the new view.
  async function flush() {
    if (!drafts.get(key) || drafts.get(key).conflict) return
    if (mounted.current) {
      setSaving(true)
      setMessage('')
    }
    try {
      const sent = await drafts.send(key, ({ source, revision }) =>
        syncRef.current.saveSharedNote(spaceId, id, revision, source),
      )
      if (sent && mounted.current) {
        setSaved(true)
        setResult((current) =>
          current?.note
            ? {
                note: {
                  ...current.note,
                  ...sent,
                  body: sharedDisplay(current.note, sent.source),
                },
              }
            : current,
        )
      }
    } catch (e) {
      if (mounted.current && e?.code !== 'conflict') setMessage(sharedError(e))
    } finally {
      if (mounted.current) {
        setDraft(drafts.get(key))
        setSaving(false)
      }
    }
  }
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(() => {
    if (!draft || saving || conflict || message) return
    const timer = setTimeout(() => flushRef.current(), SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [draft, saving, conflict, message])
  useEffect(() => {
    mounted.current = true
    drafts.open.add(key)
    return () => {
      mounted.current = false
      drafts.open.delete(key)
      void flushRef.current()
    }
  }, [drafts, key])
  async function restrict(member, restricted) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      await sync.spacesClient().restrict(spaceId, id, member.accountId, restricted)
      setResult(({ note }) => ({
        note: {
          ...note,
          readers: restricted
            ? [...note.readers, member.accountId]
            : note.readers.filter((a) => a !== member.accountId),
        },
      }))
    } catch (e) {
      setMessage(sharedError(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    let active = true
    setResult(null)
    syncRef.current.readSharedNote(spaceId, id).then(
      (note) => {
        if (active) setResult({ note })
      },
      (cause) => {
        if (active) setResult({ error: sharedError(cause) })
      },
    )
    return () => {
      active = false
    }
  }, [spaceId, id, attempt])
  // Reuse the personal sync schedule. A draft always keeps its original revision.
  const lastSync = useRef(sync.status.at)
  useEffect(() => {
    if (lastSync.current === sync.status.at) return
    lastSync.current = sync.status.at
    // The server answers again: a save that failed is retried without asking.
    if (draft && message && !saving) {
      void flushRef.current()
      return
    }
    if (!result?.note || busy || saving || draft || sync.status.state !== 'idle' || document.hidden)
      return
    let active = true
    syncRef.current.readSharedNote(spaceId, id, result.note).then(
      (note) => {
        if (active) setResult({ note })
      },
      (cause) => {
        if (!active) return
        if (['unauthorized', 'forbidden', 'not_found'].includes(cause.code))
          setResult({ error: sharedError(cause) })
        else setMessage(sharedError(cause))
      },
    )
    return () => {
      active = false
    }
  }, [sync.status.at, sync.status.state, busy, saving, draft, message, result, spaceId, id])
  if (!result) return <p role="status">{t('spaces.loadingNotes')}</p>
  if (result.error)
    return (
      <div className="shared-load-error">
        <p role="alert">{result.error}</p>
        <button className="button" onClick={() => retry((n) => n + 1)}>
          {t('recovery.retry')}
        </button>
        {draft && onCopy && (
          <>
            <p>{t('shared.keptDraft')}</p>
            <button className="button" onClick={() => onCopy(draft.source)}>
              {t('shared.copyDraft')}
            </button>
          </>
        )}
      </div>
    )
  const { note } = result
  const owner = note.role === 'owner'
  const editable = owner || (note.role === 'editor' && !note.readers?.length)
  const source = draft?.source ?? note.source
  function changeSource(next) {
    if (next === source) return
    setSaved(false)
    setMessage('')
    changeDraft({ source: next, revision: draft?.revision ?? note.revision })
  }
  const edit =
    editable && !conflict
      ? {
          source,
          body: draft ? sharedDisplay(note, draft.source) : note.body,
          onSource: changeSource,
          onBody: (body) => changeSource(sharedSource(note, body)),
        }
      : null
  const state = saving || (draft && !message && !conflict) ? 'saving' : saved ? 'saved' : null
  return (
    <>
      <div className="shared-origin">
        <FileSymlink size={16} aria-hidden="true" />
        <span>{note.spaceName}</span>
        {!editable && (
          <small>
            <LockKeyhole size={14} aria-hidden="true" />
            {t('changelog.readOnly')}
          </small>
        )}
        {editable && (
          <em className="shared-save-state" role="status">
            {state && t(state === 'saving' ? 'shared.saving' : 'shared.saved')}
          </em>
        )}
        {owner && note.readers && (
          <button
            className="button"
            disabled={busy}
            aria-expanded={permissions}
            onClick={() => setPermissions(!permissions)}
          >
            <UsersRound size={15} />
            {t('shared.permissions')}
          </button>
        )}
        {!draft && !saving && (
          <button
            className="icon-button"
            aria-label={t('shared.refresh')}
            title={t('shared.refresh')}
            disabled={busy}
            onClick={() => {
              setMessage('')
              retry((n) => n + 1)
            }}
          >
            <RefreshCw size={16} />
          </button>
        )}
        {onClose && (
          <button className="button quiet" onClick={onClose}>
            {t('spaces.closeNote')}
          </button>
        )}
      </div>
      {permissions && owner && (
        <div className="shared-access">
          <p>{t('shared.accessHint')}</p>
          {!note.members.length && <p>{t('shared.noMembers')}</p>}
          {note.members.map((m) => (
            <label key={m.accountId}>
              <span>{m.email}</span>
              {m.role === 'viewer' ? (
                <small>{t('shared.viewer')}</small>
              ) : (
                <select
                  disabled={busy}
                  value={note.readers.includes(m.accountId) ? 'viewer' : 'editor'}
                  onChange={(e) => restrict(m, e.target.value === 'viewer')}
                >
                  <option value="editor">{t('spaces.role.editor')}</option>
                  <option value="viewer">{t('changelog.readOnly')}</option>
                </select>
              )}
            </label>
          ))}
        </div>
      )}
      {conflict && draft && (
        <div className="shared-alert" role="alert">
          <p>{t('spaces.error.conflict')}</p>
          <div className="shared-tools">
            {onCopy && (
              <button className="button" onClick={() => onCopy(draft.source)}>
                {t('shared.copyDraft')}
              </button>
            )}
            <button className="button primary" onClick={() => setDiscard(true)}>
              {t('shared.openLatest')}
            </button>
          </div>
        </div>
      )}
      {message && (
        <div className="shared-alert" role="alert">
          <p>{message}</p>
          {draft && (
            <div className="shared-tools">
              <button className="button" disabled={saving} onClick={() => flush()}>
                {t('recovery.retry')}
              </button>
            </div>
          )}
        </div>
      )}
      {discard && (
        <ConfirmDialog
          message={t('shared.discardConfirm')}
          onAnswer={(yes) => {
            setDiscard(false)
            if (yes) reload()
          }}
        />
      )}
      <div
        className="shared-body"
        onKeyDownCapture={(event) => {
          if (!edit || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
          event.preventDefault()
          event.stopPropagation()
          void flush()
        }}
      >
        {children(
          conflict && draft
            ? { ...note, body: sharedDisplay(note, draft.source), source: draft.source }
            : note,
          edit,
        )}
      </div>
    </>
  )
}
