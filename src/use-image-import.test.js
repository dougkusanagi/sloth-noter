import test from 'node:test'
import assert from 'node:assert/strict'
import { importImageFiles } from './hooks/use-image-import.js'

test('importImageFiles imports files in sequence, appends assets and advances insertion point', async () => {
  const current = {
    current: {
      notes: [{ id: 'n1', body: 'Texto' }],
      assets: [],
    },
  }
  const inserted = []
  const commits = []
  let completed = 0

  const ok = await importImageFiles({
    files: [{ name: 'foto-1.png' }, { name: 'foto-2.jpg' }],
    point: { from: 5, to: 5 },
    noteId: 'n1',
    current,
    commit: (next) => {
      current.current = next
      commits.push(next)
    },
    invoke: null,
    importFile: async (file) => `assets/${file.name}`,
    insertMarkdown: (md, point, noteId) => {
      inserted.push({ md, point, noteId })
      return { from: point.from + md.length, to: point.from + md.length }
    },
    onComplete: () => {
      completed += 1
    },
  })

  assert.equal(ok, true)
  assert.equal(completed, 1)
  assert.equal(commits.length, 2)
  assert.deepEqual(current.current.assets, [
    { name: 'foto-1.png', src: 'assets/foto-1.png' },
    { name: 'foto-2.jpg', src: 'assets/foto-2.jpg' },
  ])
  assert.equal(inserted.length, 2)
  assert.equal(inserted[0].md, '![foto-1.png](assets/foto-1.png)')
  assert.equal(inserted[1].point.from, 5 + inserted[0].md.length)
})

test('importImageFiles stops inserting if target note disappears mid-import', async () => {
  const current = {
    current: {
      notes: [{ id: 'n1', body: '' }],
      assets: [],
    },
  }
  const inserted = []

  const ok = await importImageFiles({
    files: [{ name: 'a.png' }, { name: 'b.png' }],
    point: { from: 0, to: 0 },
    noteId: 'n1',
    current,
    commit: (next) => {
      current.current = next
    },
    invoke: null,
    importFile: async (file) => `assets/${file.name}`,
    insertMarkdown: (md) => {
      inserted.push(md)
      current.current = { ...current.current, notes: [] }
      return { from: md.length, to: md.length }
    },
  })

  assert.equal(ok, true)
  assert.equal(inserted.length, 1)
  assert.equal(current.current.assets.length, 1)
})

test('importImageFiles reports error and returns false when import fails', async () => {
  const current = { current: { notes: [{ id: 'n1', body: '' }], assets: [] } }
  let caught = null
  let started = 0

  const ok = await importImageFiles({
    files: [{ name: 'bad.png' }],
    point: { from: 0, to: 0 },
    noteId: 'n1',
    current,
    commit: () => {},
    invoke: null,
    importFile: async () => {
      throw new Error('formato inválido')
    },
    onStart: () => {
      started += 1
    },
    onError: (cause) => {
      caught = cause
    },
  })

  assert.equal(ok, false)
  assert.equal(started, 1)
  assert.equal(caught?.message, 'formato inválido')
})
