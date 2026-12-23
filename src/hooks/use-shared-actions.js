import { toast } from 'sonner'
import { Copy, FilePlus, FileText, Pencil, RefreshCw, Trash2, UsersRound } from 'lucide-react'
import { t } from '../i18n.js'
import { renameNoteDocument } from '../document-mutations.js'
import { displayName } from '../note-title.js'
import { notePath } from '../note-path.js'
import { sharedError } from '../sync/shared-errors.js'
import { sharedNoteId } from './use-shared-note.js'

/**
 * Actions on notes of a shared space, for the desktop and mobile shells. `session` is the open
 * note (useSharedNote); any other note is read, changed and saved in one step.
 * A target is `{ spaceId, spaceName, id, name }`.
 */
export function useSharedActions({
  sync,
  session,
  ask,
  onOpen,
  onRemoved,
  onPermissions,
  onCopied,
}) {
  const isOpen = (target) => session.note?.id === sharedNoteId(target)
  const fail = (cause) => toast.error(sharedError(cause))

  /** The latest text of a note here: open, waiting to be sent, or read from the space. */
  async function latest(target) {
    if (isOpen(target)) return session.current()
    const note = await sync.readSharedNote(target.spaceId, target.id)
    const draft = sync.sharedDrafts.get(sync.sharedDraftKey(target.spaceId, target.id))
    return draft ? { ...note, body: draft.source, revision: draft.revision } : note
  }
  /** Saves a whole note; a draft with the same text has nothing left to send. */
  async function save(target, change) {
    const result = await sync.saveSharedNote(target.spaceId, target.id, change)
    sync.sharedDrafts.delete(sync.sharedDraftKey(target.spaceId, target.id))
    return result
  }

  async function rename(target) {
    const proposed = (
      await ask({ kind: 'prompt', label: t('dialog.renameLabel'), initial: target.name })
    )?.trim()
    if (!proposed || proposed === target.name) return
    try {
      const open = isOpen(target)
      const note = await latest(target)
      const alone = { notes: [{ ...note, id: target.id }], trash: [] }
      const renamed = renameNoteDocument(alone, target.id, proposed, { strict: false })
      if (!renamed.document) return
      const [{ body }] = renamed.document.notes
      if (open) session.edit(body)
      else await save(target, { revision: note.revision, body })
    } catch (cause) {
      fail(cause)
    }
  }

  async function trash(target) {
    const name = displayName(target.name)
    const accepted = await ask({
      kind: 'confirm',
      message: t('shared.trashConfirm', { name, space: target.spaceName }),
      confirmLabel: t('shared.trash'),
    })
    if (!accepted) return
    try {
      // Text still being typed goes along, so undoing brings it back.
      const note = await latest(target)
      const { revision } = await save(target, {
        revision: note.revision,
        body: note.body,
        trashed: true,
      })
      onRemoved?.(target)
      toast(t('shared.trashed', { name }), {
        action: {
          label: t('board.undo'),
          onClick: () =>
            sync
              .saveSharedNote(target.spaceId, target.id, { revision, body: note.body })
              .catch(fail),
        },
      })
    } catch (cause) {
      fail(cause)
    }
  }

  async function copyPath(target) {
    try {
      await navigator.clipboard.writeText(notePath({ name: target.name, group: target.spaceName }))
      if (onCopied) onCopied()
      else toast.success(t('toast.pathCopied'))
    } catch {
      toast.error(t('toast.pathCopyFailed'))
    }
  }

  async function create(space) {
    const note = { id: crypto.randomUUID(), name: 'new note.md', body: '# \n' }
    try {
      await sync.publishSharedNote(space.id, note)
      onOpen({ spaceId: space.id, spaceName: space.name, id: note.id, name: note.name })
    } catch (cause) {
      fail(cause)
    }
  }

  /** Entries of a note's menu, `[Icon, label, action]`; null is a separator. */
  function menu(target, { readOnly, owner, open = true } = {}) {
    const current = isOpen(target)
    return [
      ...(open ? [[FileText, t('tabs.open'), () => onOpen(target)]] : []),
      ...(readOnly ? [] : [[Pencil, t('library.rename'), () => rename(target)]]),
      [Copy, t('library.copyPath'), () => copyPath(target)],
      ...(current ? [[RefreshCw, t('shared.refresh'), () => refresh()]] : []),
      ...(owner ? [[UsersRound, t('shared.permissions'), () => onPermissions(target)]] : []),
      ...(readOnly ? [] : [null, [Trash2, t('shared.trash'), () => trash(target)]]),
    ]
  }
  function refresh() {
    // Unsaved text is saved, not dropped; only an idle note is read again.
    if (session.saving || session.conflict) return session.save()
    session.reload()
  }
  const newNote = (space) => [FilePlus, t('menu.newNote'), () => create(space)]

  return { rename, trash, copyPath, create, refresh, menu, newNote }
}
