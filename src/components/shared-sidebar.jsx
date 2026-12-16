import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Folder, RefreshCw } from 'lucide-react'
import { t } from '../i18n.js'
import { Markdown } from '../markdown.jsx'
import { displayName } from '../note-title.js'

function SpaceFolder({ space, sync, initiallyOpen }) {
  const [open, setOpen] = useState(initiallyOpen)
  const [notes, setNotes] = useState(null)
  const [selected, setSelected] = useState(null)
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
      () => {
        if (active) setNotes({ error: true })
      },
    )
    return () => {
      active = false
    }
  }, [open, space.id])

  return (
    <details
      className="note-group"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary title={space.name}>
        <ChevronRight className="folder-chevron" size={13} aria-hidden="true" />
        <Folder className="folder-icon" size={14} aria-hidden="true" />
        <span className="folder-name">{space.name}</span>
      </summary>
      {open && (
        <>
          {!notes && <p role="status">{t('spaces.loadingNotes')}</p>}
          {notes?.error && <p role="alert">{t('spaces.sidebarLoadError')}</p>}
          {notes?.items?.length === 0 && <p>{t('spaces.noNotes')}</p>}
          {notes?.items.map((note) => (
            <div className="note-list-row" key={note.id}>
              <button
                type="button"
                className="note-item shared-sidebar-note"
                title={displayName(note.name)}
                onClick={() => setSelected(note)}
              >
                {displayName(note.name)}
              </button>
            </div>
          ))}
          {selected && (
            <SharedNoteDialog
              title={displayName(selected.name)}
              load={() => syncRef.current.readSharedNote(space.id, selected.id)}
              onClose={() => setSelected(null)}
            />
          )}
        </>
      )}
    </details>
  )
}

function SharedNoteDialog({ title, load, onClose }) {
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
      () => {
        if (active) setResult({ error: true })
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
      className="ai-preview shared-sidebar-reader"
      aria-label={title}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2>{title}</h2>
      {!result && <p role="status">{t('spaces.loadingNotes')}</p>}
      {result?.error && <p role="alert">{t('spaces.sidebarLoadError')}</p>}
      {result?.note && <Markdown text={result.note.body} />}
      <footer>
        <button type="button" className="button" onClick={onClose}>
          {t('spaces.closeNote')}
        </button>
      </footer>
    </dialog>,
    document.body,
  )
}

export function SharedSidebar({ sync, destination }) {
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
          initiallyOpen={space.id === destination}
        />
      ))}
    </section>
  )
}
