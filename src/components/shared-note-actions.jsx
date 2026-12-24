import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog, Modal, PromptDialog } from './dialogs.jsx'
import { SharedLoading } from './shared-loading.jsx'
import { ContextMenu } from './context-menu.jsx'
import { t } from '../i18n.js'
import { displayName } from '../note-title.js'
import { FileSymlink, LockKeyhole, MoreHorizontal } from 'lucide-react'
import { sharedError } from '../sync/shared-errors.js'
import { sharedNoteId, useSharedNote } from '../hooks/use-shared-note.js'
import { useSharedActions } from '../hooks/use-shared-actions.js'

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
                onClick={() => onOpen({ spaceId: space.id, spaceName: space.name, id, name })}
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

/**
 * What only a shared note shows: its space, the access and the save state. It sits where its
 * width can change without moving the text of the note.
 */
export function SharedStatus({ session }) {
  const { note, saving, saved } = session
  return (
    <div className="shared-status">
      <FileSymlink size={14} aria-hidden="true" />
      <span className="shared-status-space" title={note.shared.spaceName}>
        {note.shared.spaceName}
      </span>
      {note.shared.editable ? (
        <span className="shared-save-state" role="status">
          {saving ? t('shared.saving') : saved ? t('shared.saved') : ''}
        </span>
      ) : (
        <small>
          <LockKeyhole size={12} aria-hidden="true" />
          {t('changelog.readOnly')}
        </small>
      )}
    </div>
  )
}

/** A save that stopped. It floats over the note, so it does not push the text while typing. */
export function SharedAlert({ session, onCopy }) {
  const { note, message, conflict } = session
  const [discard, setDiscard] = useState(false)
  if (!note || (!message && !conflict)) return null
  return (
    <>
      <div className="shared-alert" role="alert">
        <p>{conflict ? t('spaces.error.conflict') : message}</p>
        <div className="shared-tools">
          {conflict ? (
            <>
              <button type="button" className="button" onClick={() => onCopy(note.body)}>
                {t('shared.copyDraft')}
              </button>
              <button type="button" className="button primary" onClick={() => setDiscard(true)}>
                {t('shared.openLatest')}
              </button>
            </>
          ) : (
            <button type="button" className="button" onClick={session.retry}>
              {t('recovery.retry')}
            </button>
          )}
        </div>
      </div>
      {discard && (
        <ConfirmDialog
          message={t('shared.discardConfirm')}
          onAnswer={(yes) => {
            setDiscard(false)
            if (yes) session.reload()
          }}
        />
      )}
    </>
  )
}

/** The owner chooses who only reads this note. */
export function SharedAccessDialog({ note, onRestrict, onClose }) {
  const [busy, setBusy] = useState(false)
  const { members, readers } = note.shared
  const close = useRef(null)
  useEffect(() => {
    const before = document.activeElement
    close.current?.focus()
    return () => before?.isConnected && before.focus()
  }, [])
  return (
    <Modal
      label={t('shared.permissions')}
      className="shared-access"
      backdropClose={onClose}
      onEscape={onClose}
      focusables={(dialog) => [...dialog.querySelectorAll('select, button')]}
    >
      <h2>{t('shared.permissions')}</h2>
      <p>{t('shared.accessHint')}</p>
      {!members.length && <p>{t('shared.noMembers')}</p>}
      {members.map((member) => (
        <label key={member.accountId}>
          <span>{member.email}</span>
          {member.role === 'viewer' ? (
            <small>{t('shared.viewer')}</small>
          ) : (
            <select
              disabled={busy}
              value={readers.includes(member.accountId) ? 'viewer' : 'editor'}
              onChange={async (event) => {
                setBusy(true)
                await onRestrict(member, event.target.value === 'viewer')
                setBusy(false)
              }}
            >
              <option value="editor">{t('spaces.role.editor')}</option>
              <option value="viewer">{t('changelog.readOnly')}</option>
            </select>
          )}
        </label>
      ))}
      <button ref={close} type="button" className="dialog-close" onClick={onClose}>
        {t('dialog.close')}
      </button>
    </Modal>
  )
}

/**
 * Shared notes on mobile: the open note (or null), the actions of its menus and the dialogs they
 * open, which the shell renders once.
 */
export function useMobileShared({ sync, target, onOpen, onRemoved, onCopied }) {
  const session = useSharedNote(sync, target)
  const [asking, setAsking] = useState(null)
  const [accessKey, setAccessKey] = useState(null)
  const actions = useSharedActions({
    sync,
    session,
    ask: (question) => new Promise((resolve) => setAsking({ ...question, resolve })),
    onOpen,
    onRemoved,
    onCopied,
    onPermissions: (note) => {
      if (session.note?.id !== sharedNoteId(note)) onOpen(note)
      setAccessKey(sharedNoteId(note))
    },
  })
  function answer(value) {
    asking.resolve(value)
    setAsking(null)
  }
  const dialogs = (
    <>
      {asking?.kind === 'confirm' && (
        <ConfirmDialog
          message={asking.message}
          confirmLabel={asking.confirmLabel}
          onAnswer={answer}
        />
      )}
      {asking?.kind === 'prompt' && (
        <PromptDialog label={asking.label} initial={asking.initial} onAnswer={answer} />
      )}
      {session.note?.shared.owner && accessKey === session.note.id && (
        <SharedAccessDialog
          note={session.note}
          onRestrict={session.restrict}
          onClose={() => setAccessKey(null)}
        />
      )}
    </>
  )
  return { session, actions, dialogs }
}

/** Menu button of the open shared note, for the mobile header. */
export function SharedNoteMenu({ note, target, actions }) {
  const [menu, setMenu] = useState(null)
  return (
    <>
      <button
        type="button"
        className="mobile-icon"
        aria-label={t('mobile.noteActions', { name: displayName(note.name) })}
        aria-haspopup="menu"
        onClick={(event) => {
          const { right, bottom } = event.currentTarget.getBoundingClientRect()
          setMenu({ x: right, y: bottom })
        }}
      >
        <MoreHorizontal size={22} aria-hidden="true" />
      </button>
      {menu && (
        <ContextMenu
          {...menu}
          label={t('noteHeader.menu')}
          items={actions.menu(
            { ...target, spaceName: note.shared.spaceName, name: note.name },
            { readOnly: note.readOnly, owner: note.shared.owner, open: false },
          )}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  )
}

/** The open shared note on mobile; `children` draws the text. */
export function SharedNoteView({ session, onCopy, children }) {
  const { note, error } = session
  if (error)
    return (
      <div className="shared-load-error">
        <p role="alert">{error}</p>
        <button type="button" className="button" onClick={session.retry}>
          {t('recovery.retry')}
        </button>
        {session.keptDraft && (
          <>
            <p>{t('shared.keptDraft')}</p>
            <button type="button" className="button" onClick={() => onCopy(session.keptDraft)}>
              {t('shared.copyDraft')}
            </button>
          </>
        )}
      </div>
    )
  if (!note) return <SharedLoading />
  return (
    <>
      <SharedStatus session={session} />
      <SharedAlert session={session} onCopy={onCopy} />
      <div className="shared-body">{children(note)}</div>
    </>
  )
}
