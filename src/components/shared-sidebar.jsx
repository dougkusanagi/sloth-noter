import { useEffect, useRef, useState } from 'react'
import { ChevronRight, MoreHorizontal, RefreshCw, Trash2, UsersRound } from 'lucide-react'
import { t } from '../i18n.js'
import { displayName, notePreview } from '../note-title.js'
import { ContextMenu } from './context-menu.jsx'
import { SharedLoading } from './shared-loading.jsx'
import { NoteItemContent } from './note-item.jsx'

function SpaceFolder({ space, sync, initiallyOpen, revision, actions, onOpen, selected, mobile }) {
  const [open, setOpen] = useState(initiallyOpen)
  const [attempt, retry] = useState(0)
  const [menu, setMenu] = useState(null)
  const syncRef = useRef(sync)
  syncRef.current = sync
  const list = sync.sharedLists[space.id]

  useEffect(() => {
    if (open) void syncRef.current.loadSharedNotes(space.id)
  }, [open, space.id, attempt, revision, sync.status.hasSpaceKeys])

  const target = (note) => ({
    spaceId: space.id,
    spaceName: space.name,
    id: note.id,
    name: note.name,
  })
  const newNote = space.role === 'viewer' ? [] : [actions.newNote(space)]
  function openMenu(event, items) {
    event.preventDefault()
    event.stopPropagation()
    if (items.length) setMenu({ x: event.clientX, y: event.clientY, items })
  }
  const noteMenu = (note) => [
    ...newNote,
    ...(newNote.length ? [null] : []),
    ...actions.menu(target(note), {
      readOnly: note.readOnly,
      owner: space.role === 'owner',
      open: false,
    }),
  ]

  return (
    <details
      className="note-group space-folder"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onContextMenu={(event) => openMenu(event, newNote)}
    >
      <summary title={space.name}>
        <ChevronRight className="folder-chevron" size={13} aria-hidden="true" />
        <UsersRound className="folder-icon" size={17} aria-hidden="true" />
        <span className="folder-name">{space.name}</span>
        {list?.items && <span className="count">{list.items.length}</span>}
      </summary>
      {open && (
        <>
          {!list?.items && !list?.error && <SharedLoading list />}
          {list?.error && (
            <div className="shared-load-error">
              <p role="alert">{list.error}</p>
              <button type="button" className="button" onClick={() => retry((n) => n + 1)}>
                {t('recovery.retry')}
              </button>
            </div>
          )}
          {list?.items?.length === 0 && <p>{t('spaces.noNotes')}</p>}
          {list?.items?.map((note) => {
            const name = note.name ? displayName(note.name) : t('shared.unreadable')
            const current =
              selected?.spaceId === space.id && selected.id === note.id ? 'page' : undefined
            if (!note.name)
              return (
                <div className={mobile ? 'mobile-note-row' : 'note-list-row'} key={note.id}>
                  <button
                    type="button"
                    disabled
                    title={name}
                    className={mobile ? 'mobile-note-open' : 'note-item'}
                  >
                    {name}
                  </button>
                </div>
              )
            const pending = !current &&
              sync.sharedDrafts.get(sync.sharedDraftKey(space.id, note.id)) && (
                <small className="shared-pending">{t('shared.pending')}</small>
              )
            const common = {
              type: 'button',
              'aria-label': name,
              'aria-current': current,
              onClick: () => onOpen(target(note)),
              onContextMenu: (event) => openMenu(event, noteMenu(note)),
            }
            return mobile ? (
              <div className="mobile-note-row" key={note.id}>
                <NoteItemContent note={note} mobile>
                  {(content) => (
                    <button {...common} className="mobile-note-open">
                      {content}
                      {pending}
                    </button>
                  )}
                </NoteItemContent>
                <button
                  type="button"
                  className="mobile-icon"
                  aria-label={t('mobile.noteActions', { name })}
                  onClick={(event) => openMenu(event, noteMenu(note))}
                >
                  <MoreHorizontal size={20} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="note-list-row" key={note.id}>
                <button {...common} className="note-item" title={note.name}>
                  <NoteItemContent note={note} preview={notePreview(note.body)} />
                  {pending}
                </button>
                {!note.readOnly && (
                  <button
                    type="button"
                    className="library-remove"
                    title={t('shared.trash')}
                    aria-label={`${t('shared.trash')}: ${name}`}
                    onClick={() => actions.trash(target(note))}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            )
          })}
        </>
      )}
      {menu && <ContextMenu {...menu} label={t('library.menu')} onClose={() => setMenu(null)} />}
    </details>
  )
}

export function SharedSidebar({ sync, destination, actions, onOpen, selected, mobile = false }) {
  const syncRef = useRef(sync)
  syncRef.current = sync
  const [result, setResult] = useState(null)
  const [revision, refresh] = useState(0)
  const account = sync.status.account?.email
  const server = sync.status.server

  useEffect(() => {
    if (!syncRef.current.spacesClient()) return
    let active = true
    const showCopy = (items) => {
      if (active) setResult((shown) => (shown?.items ? shown : { ...shown, items }))
    }
    syncRef.current.listSpaces(showCopy).then(
      (items) => {
        if (active) setResult({ items })
      },
      () => {
        if (active) setResult((shown) => ({ ...shown, error: true }))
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
          key={space.id}
          space={space}
          sync={sync}
          revision={revision}
          actions={actions}
          onOpen={onOpen}
          selected={selected}
          mobile={mobile}
          initiallyOpen={space.id === destination}
        />
      ))}
    </section>
  )
}
