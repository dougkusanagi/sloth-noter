import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newDocument, validateDocument } from './storage.js'
import {
  importMobileNote,
  groupMobileNotes,
  openExternalMobileNote,
  pinMobileNotes,
  restoreMobileNotes,
  trashMobileNotes,
  newMobileNote,
  renameMobileNote,
  updateMobileNote,
} from './mobile/note-actions.js'

test('mobile creation and title edits keep a valid document and unique filenames', () => {
  const original = newDocument()
  const created = newMobileNote(original, 'Compras', 'shopping')
  assert.equal(created.notes[0].body, '# Compras')
  assert.equal(created.activeId, 'shopping')
  assert.equal(original.notes.length, 1)
  const duplicate = newMobileNote(created, 'Compras', 'duplicate')
  assert.equal(duplicate.notes[0].name, 'Compras (2).md')
  const edited = updateMobileNote(duplicate, 'shopping', '# Reunião\n\nação 🦥')
  assert.equal(edited.notes.find((note) => note.id === 'shopping').name, 'Reunião.md')
  validateDocument(edited)
})

test('a help note keeps its full body and gets a unique filename', () => {
  const blank = newDocument()
  const original = { ...blank, notes: [], openIds: [], activeId: null }
  const help = newMobileNote(original, 'Welcome.md', 'help', '# Welcome\n\nAjuda')
  assert.equal(help.notes[0].body, '# Welcome\n\nAjuda')
  assert.equal(help.notes[0].name, 'Welcome.md')
  const duplicate = newMobileNote(help, 'Welcome.md', 'help-2', '# Welcome\n\nOutra')
  assert.equal(duplicate.notes[0].name, 'Welcome (2).md')
  validateDocument(duplicate)
})

test('renaming a title updates wiki references in active and trashed notes', () => {
  let document = newMobileNote(newDocument(), 'Compras', 'shopping')
  document = {
    ...document,
    notes: [
      ...document.notes,
      { id: 'link', name: 'Link.md', body: '# Link\n[[Compras]]', revision: 0 },
    ],
    trash: [
      {
        note: { id: 'deleted', name: 'Deleted.md', body: '# Deleted\n[[Compras]]', revision: 0 },
        index: 0,
        deletedAt: 0,
      },
    ],
  }
  const next = renameMobileNote(document, 'shopping', 'Mercado').document
  assert.equal(next.notes.at(-1).body, '# Link\n[[Mercado]]')
  assert.equal(next.trash[0].note.body, '# Deleted\n[[Mercado]]')
  assert.equal(updateMobileNote(next, 'shopping', '# Mercado'), next)
  assert.equal(updateMobileNote(next, 'missing', '# Missing'), next)
})

test('external notes keep their filename and do not acquire a mandatory title', () => {
  const document = newMobileNote(newDocument(), 'External', 'external')
  document.notes[0].external = { path: '/tmp/external.md' }
  const next = updateMobileNote(document, 'external', 'plain text')
  assert.equal(next.notes[0].body, 'plain text')
  assert.equal(next.notes[0].name, 'External.md')
})

test('explicit rename rejects duplicates, invalid names and external files', () => {
  const document = newMobileNote(newDocument(), 'Compras', 'shopping')
  assert.equal(renameMobileNote(document, 'shopping', '').error, 'mobile.invalidName')
  assert.equal(renameMobileNote(document, 'shopping', 'a/b').error, 'mobile.invalidName')
  const duplicate = newMobileNote(document, 'Outro', 'other')
  assert.equal(renameMobileNote(duplicate, 'shopping', 'outro').error, 'error.nameExists')
  const next = renameMobileNote(document, 'shopping', 'Mercado.md').document
  assert.equal(next.notes[0].body, '# Mercado')
  document.notes[0].external = { path: '/tmp/a.md' }
  assert.equal(renameMobileNote(document, 'shopping', 'Novo').error, 'external.noRename')
})

test('an imported file keeps its heading or takes the file name as title', () => {
  const blank = { ...newDocument(), notes: [], openIds: [], activeId: null }
  const titled = importMobileNote(blank, 'qualquer.md', '# Receita\r\n\nBolo', 'a')
  assert.equal(titled.notes[0].body, '# Receita\n\nBolo')
  assert.equal(titled.notes[0].name, 'Receita.md')
  assert.equal(titled.activeId, 'a')
  const plain = importMobileNote(titled, '/Download/Lista de compras.markdown', 'pão', 'b')
  assert.equal(plain.notes[0].body, '# Lista de compras\n\npão')
  assert.equal(plain.notes[0].name, 'Lista de compras.md')
  const unnamed = importMobileNote(plain, '', 'texto', 'c')
  assert.equal(unnamed.notes[0].body, '# Nota\n\ntexto')
  validateDocument(unnamed)
})

test('a file opened in place keeps its text and address, and reopening reuses the note', () => {
  const blank = { ...newDocument(), notes: [], openIds: [], activeId: null }
  const uri = 'content://files/document/42'
  const opened = openExternalMobileNote(blank, { name: 'Diário.md', uri, text: 'sem título' }, 'x')
  const note = opened.notes[0]
  assert.equal(note.body, 'sem título')
  assert.equal(note.name, 'Diário.md')
  assert.deepEqual(note.external, { path: uri, seen: 'sem título', label: 'Diário.md' })
  assert.equal(opened.activeId, 'x')
  validateDocument(opened)

  const changed = openExternalMobileNote(opened, { name: 'Diário.md', uri, text: 'novo' }, 'y')
  assert.equal(changed.notes.length, 1)
  assert.equal(changed.notes[0].body, 'novo')
  assert.equal(changed.notes[0].external.seen, 'novo')

  const edited = updateMobileNote(changed, 'x', 'editado aqui')
  const kept = openExternalMobileNote(edited, { name: 'Diário.md', uri, text: 'de fora' }, 'z')
  assert.equal(kept.notes[0].body, 'editado aqui')
  assert.equal(kept.notes[0].external.seen, 'novo')
  assert.equal(kept.notes[0].name, 'Diário.md')
})

test('selected notes are pinned, grouped, trashed and restored together', () => {
  const base = {
    ...newDocument(),
    notes: [
      { id: 'a', name: 'A.md', body: '# A', revision: 0 },
      { id: 'b', name: 'B.md', body: '# B', revision: 0 },
      { id: 'c', name: 'C.md', body: '# C', revision: 0 },
      {
        id: 'x',
        name: 'X.md',
        body: 'x',
        revision: 0,
        external: { path: 'content://x', seen: 'x' },
      },
    ],
    openIds: ['a'],
    activeId: 'a',
    pinnedIds: ['a'],
    groups: ['Trabalho'],
  }
  const pinned = pinMobileNotes(base, ['a', 'b', 'missing'], true)
  assert.deepEqual(pinned.pinnedIds, ['a', 'b'])
  assert.deepEqual(pinMobileNotes(pinned, ['a', 'b'], false).pinnedIds, [])

  const grouped = groupMobileNotes(base, ['b', 'c', 'x'], 'Trabalho')
  assert.deepEqual(
    grouped.notes.map((note) => note.group),
    [undefined, 'Trabalho', 'Trabalho', undefined],
  )

  const { document: trashed, ...undo } = trashMobileNotes(pinned, ['a', 'c'], 1)
  assert.deepEqual(
    trashed.notes.map((note) => note.id),
    ['b', 'x'],
  )
  const restored = restoreMobileNotes(trashed, undo)
  assert.deepEqual(restored.notes.map((note) => note.id).sort(), ['a', 'b', 'c', 'x'])
  assert.ok(restored.pinnedIds.includes('a'))
  assert.ok(restored.pinnedIds.includes('b'))
  validateDocument(restored)
})
