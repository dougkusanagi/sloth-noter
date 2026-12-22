import { useEffect, useRef, useState } from 'react'
import { ChevronRight, FileSymlink, RefreshCw, UsersRound } from 'lucide-react'
import { t } from '../i18n.js'
import { sharedError } from './shared-note-actions.jsx'
import { displayName } from '../note-title.js'

function SpaceFolder({ space, sync, initiallyOpen, onOpen, selected }) {
  const isOpen = (note) => selected?.spaceId === space.id && selected.id === note.id
  const [open, setOpen] = useState(initiallyOpen)
  const [attempt, retry] = useState(0)
  const [notes, setNotes] = useState(null)
  const syncRef = useRef(sync)
  syncRef.current = sync

  useEffect(() => {
    if (!open) return
    let active = true
    setNotes(null)
    syncRef.current.listSharedNotes(space.id).then(
      (items) => {
        if (active) setNotes({ items })
      },
      (cause) => {
        if (active) setNotes({ error: sharedError(cause) })
      },
    )
    return () => {
      active = false
    }
  }, [open, space.id, attempt, sync.status.hasSpaceKeys])

  return (
    <details
      className="note-group space-folder"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary title={space.name}>
        <ChevronRight className="folder-chevron" size={13} aria-hidden="true" />
        <UsersRound className="folder-icon" size={17} aria-hidden="true" />
        <span className="folder-name">{space.name}</span>
        {notes?.items && <span className="count">{notes.items.length}</span>}
      </summary>
      {open && (
        <>
          {!notes && <p role="status">{t('spaces.loadingNotes')}</p>}
          {notes?.error && (
            <div className="shared-load-error">
              <p role="alert">{notes.error}</p>
              <button type="button" className="button" onClick={() => retry((n) => n + 1)}>
                {t('recovery.retry')}
              </button>
            </div>
          )}
          {notes?.items?.length === 0 && <p>{t('spaces.noNotes')}</p>}
          {notes?.items?.map((note) => (
            <div className="note-list-row" key={note.id}>
              <button
                type="button"
                className="note-item shared-sidebar-note"
                title={note.name ? displayName(note.name) : t('shared.unreadable')}
                disabled={!note.name}
                aria-current={isOpen(note) ? 'page' : undefined}
                onClick={() => onOpen(space, note)}
              >
                <FileSymlink size={15} aria-hidden="true" />
                <span>{note.name ? displayName(note.name) : t('shared.unreadable')}</span>
                {!isOpen(note) && sync.sharedDrafts.get(sync.sharedDraftKey(space.id, note.id)) && (
                  <small className="shared-pending">{t('shared.pending')}</small>
                )}
              </button>
            </div>
          ))}
        </>
      )}
    </details>
  )
}

export function SharedSidebar({ sync, destination, onOpen, selected }) {
  const syncRef = useRef(sync)
  syncRef.current = sync
  const [result, setResult] = useState(null)
  const [revision, refresh] = useState(0)
  const account = sync.status.account?.email
  const server = sync.status.server

  useEffect(() => {
    const client = syncRef.current.spacesClient()
    if (!client) return
    let active = true
    client.listSpaces().then(
      (items) => {
        if (active) setResult({ items })
      },
      () => {
        if (active) setResult({ error: true })
      },
    )
    return () => {
      active = false
    }
  }, [account, server, revision])

  if (!account || (!result?.error && !result?.items?.length)) return null
  return (
    <section className="shared-sidebar" aria-label={t('spaces.title')}>
      <div className="shared-sidebar-heading">
        <span>{t('spaces.title')}</span>
        <button
          type="button"
          className="icon-button"
          aria-label={t('spaces.refreshSidebar')}
          title={t('spaces.refreshSidebar')}
          onClick={() => refresh((current) => current + 1)}
        >
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      </div>
      {result.error && <p role="alert">{t('spaces.sidebarLoadError')}</p>}
      {result.items?.map((space) => (
        <SpaceFolder
          key={space.id + ':' + revision}
          space={space}
          sync={sync}
          onOpen={onOpen}
          selected={selected}
          initiallyOpen={space.id === destination}
        />
      ))}
    </section>
  )
}
