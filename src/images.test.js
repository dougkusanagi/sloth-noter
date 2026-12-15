import test from 'node:test'
import assert from 'node:assert/strict'
import {
  importImage,
  bytesDataUrl,
  markdownImage,
  formatImageInsertion,
  isChangelogImage,
  libraryImages,
  resolveImage,
  removeDocumentImage,
} from './images.js'

test('removing an embedded image keeps alternative text in notes and trash', () => {
  const source = 'data:image/png;base64,AAAA'
  const note = { id: 'a', revision: 0, body: `Texto ![Foto](${source}) fim` }
  const result = removeDocumentImage({ notes: [note], trash: [{ note }], assets: [] }, source)
  assert.equal(result.notes[0].body, 'Texto Foto fim')
  assert.equal(result.trash[0].note.body, 'Texto Foto fim')
  assert.equal(note.revision, 0)
})

test('removing a file image handles encoded paths and reference-style images', () => {
  const note = {
    id: 'a',
    revision: 0,
    body: '# Nota\n\n![Foto][img]\n\n[img]: <assets/minha%20foto.png>',
  }
  const result = removeDocumentImage(
    { notes: [note], trash: [], assets: [] },
    'assets/minha foto.png',
  )
  assert.equal(result.notes[0].body, '# Nota\n\nFoto\n\n')
})
test('imports actual raster bytes even without a browser MIME type and rejects disguised text', async () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1])
  const file = { name: 'photo.png', size: bytes.length, arrayBuffer: async () => bytes.buffer }
  assert.equal(await importImage(file), bytesDataUrl(bytes, 'photo.png'))
  await assert.rejects(
    importImage({
      ...file,
      arrayBuffer: async () => new TextEncoder().encode('not an image').buffer,
    }),
  )
  assert.equal(markdownImage('Foto', 'assets/my photo.png'), '![Foto](<assets/my photo.png>)')
})

test('desktop imports persist the original image bytes through the native writer', async () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1])
  const calls = []
  const src = await importImage(
    { name: 'foto.png', size: bytes.length, arrayBuffer: async () => bytes.buffer },
    async (command, args) => calls.push({ command, args }),
  )
  assert.match(src, /^assets\/.*-foto\.png$/)
  assert.equal(calls[0].command, 'image_write')
  assert.equal(calls[0].args.name, src)
  assert.deepEqual(calls[0].args.bytes, [...bytes])
})

test('library paths are normalized so usage and deletion agree for legacy images', () => {
  const document = {
    notes: [{ id: 'active', body: '![Foto](<./photos/Pasted image.png>)' }],
    trash: [],
    assets: [{ src: './photos/Pasted%20image.png', name: 'Foto' }],
  }
  const disk = [{ src: 'photos/Pasted image.png', name: 'Pasted image.png' }]
  assert.deepEqual(libraryImages(document, disk), [
    {
      src: 'photos/Pasted image.png',
      name: 'Foto',
      noteIds: ['active'],
    },
  ])
  document.trash = [{ note: document.notes[0] }]
  document.notes = []
  assert.deepEqual(libraryImages(document, disk)[0].noteIds, ['active'])
  document.trash = []
  assert.deepEqual(libraryImages(document, disk)[0].noteIds, [])
})

test('current and legacy help illustrations resolve locally without a network request', async () => {
  const { WELCOME_IMAGE } = await import('./welcome.js')
  const expected = new URL('./assets/welcome-sloth.png', import.meta.url).href
  assert.equal(await resolveImage(WELCOME_IMAGE), expected)
  assert.equal(
    await resolveImage(
      'https://raw.githubusercontent.com/dougkusanagi/sloth-noter/main/motion/assets/sloth-hero.png',
    ),
    expected,
  )
  assert.equal(await resolveImage('https://example.com/photo.png'), 'https://example.com/photo.png')
})

test('release-note illustrations resolve offline without reading the vault', async () => {
  assert.equal(
    await resolveImage('/changelog/insert-block-shortcuts.png'),
    '/changelog/insert-block-shortcuts.png',
  )
})

test('formatImageInsertion inserts inline on a line with text and as a block on an empty line', () => {
  const md = '![print](assets/print.png)'
  // End of a task line -> inline with leading space
  const task = '# Crônicas\n- [ ] Configurar email'
  assert.equal(formatImageInsertion(task, task.length, task.length, md), ` ${md}`)

  // Middle of a sentence -> inline with spaces around
  const mid = '# Nota\nVeja o print aqui'
  const pos = mid.indexOf('aqui')
  assert.equal(formatImageInsertion(mid, pos, pos, md), `${md} `)

  // Empty line -> block with trailing newline
  const empty = '# Nota\n\n'
  assert.equal(formatImageInsertion(empty, empty.length, empty.length, md), `${md}\n`)
})

test('isChangelogImage accepts versioned filenames and rejects traversal', () => {
  assert.equal(isChangelogImage('/changelog/0.67.0-sync-depois-desktop.png'), true)
  assert.equal(isChangelogImage('/changelog/0.69.0-thumbs-inline.png'), true)
  assert.equal(isChangelogImage('/changelog/atalhos-formatacao.svg'), true)
  assert.equal(isChangelogImage('/changelog/../secret.png'), false)
  assert.equal(isChangelogImage('assets/foto.png'), false)
})

test('formatImageInsertion places images below the title and preserves its text', () => {
  const note = '# Viagem\n\nAnotações'
  assert.equal(formatImageInsertion(note, 8, 8, '![Foto](foto.png)'), '\n![Foto](foto.png)\n')
  // Before the title text -> inline thumbnail before the H1 heading
  assert.equal(
    formatImageInsertion(note, 2, 2, '![Logo](assets/logo.png)'),
    '![Logo](assets/logo.png) ',
  )
})

test('removeDocumentImage removes a leading H1 title image cleanly', () => {
  const doc = {
    notes: [
      {
        id: 'loja',
        name: 'Loja Online.md',
        body: '# ![denim.png](assets/denim.png) Loja Online\n\nPedidos',
        revision: 0,
      },
    ],
    trash: [],
    assets: [{ name: 'denim.png', src: 'assets/denim.png' }],
  }
  const next = removeDocumentImage(doc, 'assets/denim.png')
  assert.equal(next.notes[0].body, '# Loja Online\n\nPedidos')
})
