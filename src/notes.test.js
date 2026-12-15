import test from 'node:test'
import assert from 'node:assert/strict'
import {
  headingFileName,
  isDiscardableEmptyNote,
  nameFromHeading,
  reconcileHeadingNames,
  uniqueName,
} from './notes.js'

test('identifies untouched new notes that can be discarded', () => {
  assert.equal(isDiscardableEmptyNote({ name: 'new note.md', body: '', revision: 0 }), true)
  assert.equal(isDiscardableEmptyNote({ name: 'new note.md', body: '# \n', revision: 0 }), true)
  assert.equal(isDiscardableEmptyNote({ name: 'new note (7).md', body: '', revision: 0 }), true)
  assert.equal(isDiscardableEmptyNote({ name: 'new note.md', body: 'text', revision: 1 }), false)
  assert.equal(isDiscardableEmptyNote({ name: 'untitled.md', body: '', revision: 0 }), false)
})

test('uses the first H1 as a note filename', () => {
  assert.equal(nameFromHeading('intro\n# Título\n# Outro', [], 'a'), 'Título.md')
  assert.equal(
    nameFromHeading('# Título novo\n', [{ id: 'a', name: 'Antigo.md' }], 'a'),
    'Título novo.md',
  )
  assert.equal(nameFromHeading('sem título', [], 'a'), null)
})

test('makes H1 filenames portable and resolves conflicts', () => {
  const notes = [
    { id: 'a', name: 'old.md' },
    { id: 'b', name: 'Plano.md' },
  ]
  assert.equal(nameFromHeading('# Plano', notes, 'a'), 'Plano (2).md')
  assert.equal(nameFromHeading('# A/B: C?', notes, 'a'), 'A-B- C-.md')
  assert.equal(headingFileName('# **Meu título**'), 'Meu título.md')
  assert.equal(headingFileName('# CON'), '_CON.md')
})

test('reconciles saved notes with their headings without changing bodies', () => {
  const notes = [
    { id: 'a', name: 'old.md', body: '# Plano\nfirst', revision: 0 },
    { id: 'b', name: 'other.md', body: '# Plano\nsecond', revision: 1 },
    { id: 'c', name: 'untitled.md', body: 'no H1', revision: 2 },
  ]
  const document = { notes }
  const next = reconcileHeadingNames(document)
  assert.deepEqual(
    next.notes.map((note) => note.name),
    ['Plano.md', 'Plano (2).md', 'untitled.md'],
  )
  assert.deepEqual(
    next.notes.map((note) => note.body),
    notes.map((note) => note.body),
  )
  assert.strictEqual(reconcileHeadingNames(next), next)
  assert.equal(headingFileName('# A/B'), 'A-B.md')
})

test('reconciliation preserves existing duplicate-heading names regardless of file order', () => {
  const document = {
    notes: [
      { id: 'b', name: 'new note (2).md', body: '# new note\nsecond', revision: 0 },
      { id: 'a', name: 'new note.md', body: '# new note\nfirst', revision: 0 },
      { id: 'c', name: 'new note (10).md', body: '# new note\nthird', revision: 0 },
    ],
  }
  assert.strictEqual(reconcileHeadingNames(document), document)
})

test('reconciliation reserves valid heading names before naming other notes', () => {
  const document = {
    notes: [
      { id: 'a', name: 'old.md', body: '# Plano\nfirst', revision: 0 },
      { id: 'b', name: 'Plano.md', body: '# Plano\nsecond', revision: 0 },
      { id: 'c', name: 'Plano (2).md', body: '# Plano\nthird', revision: 0 },
    ],
  }
  const next = reconcileHeadingNames(document)
  assert.equal(next.notes[0].name, 'Plano (3).md')
  assert.strictEqual(next.notes[1], document.notes[1])
  assert.strictEqual(next.notes[2], document.notes[2])
  assert.strictEqual(reconcileHeadingNames(next), next)
})

test('headingFileName strips inline images from the H1 title without leaking alt text', () => {
  assert.equal(
    headingFileName('# ![denim.png](assets/denim.png) Loja Online\n\nTexto'),
    'Loja Online.md',
  )
  assert.equal(
    headingFileName('# ![foto](<assets/minha foto.png>) Ideias de Apps'),
    'Ideias de Apps.md',
  )
  assert.equal(headingFileName('# ![so-imagem.png](assets/so-imagem.png)'), null)
})

test('long heading filenames fit the native temporary-file limit without splitting Unicode', () => {
  for (const title of ['a'.repeat(600), 'á'.repeat(300), '🦥漢字'.repeat(100)]) {
    const name = headingFileName(`# ${title}`)
    assert.ok(Buffer.byteLength(`.${name}.sloth.tmp`, 'utf8') <= 255)
    assert.ok(name.endsWith('.md'))
    assert.ok(name.isWellFormed())
    assert.ok(title.startsWith(name.slice(0, -3)))
  }
  assert.equal(headingFileName(`# ${'a'.repeat(241)}`), `${'a'.repeat(241)}.md`)
})

test('long duplicate filenames leave room for numbered suffixes', () => {
  for (const title of ['a'.repeat(600), 'á🦥'.repeat(100)]) {
    const notes = []
    for (let number = 1; number <= 12; number++) {
      const name = uniqueName(notes, `${title}.md`)
      assert.ok(Buffer.byteLength(`.${name}.sloth.tmp`, 'utf8') <= 255)
      if (number > 1) assert.ok(name.endsWith(` (${number}).md`))
      assert.ok(!notes.some((note) => note.name === name))
      notes.push({ name })
    }
  }
})

test('reconciling long duplicate headings preserves names, titles and bodies after reordering', () => {
  const body = `# ${'á🦥'.repeat(100)}\n\ntexto completo`
  const document = {
    notes: [
      { id: 'a', name: 'old.md', body, revision: 0 },
      { id: 'b', name: 'other.md', body, revision: 0 },
    ],
  }
  const next = reconcileHeadingNames(document)
  assert.notEqual(next.notes[0].name, next.notes[1].name)
  for (const note of next.notes) {
    assert.equal(note.body, body)
    assert.ok(Buffer.byteLength(`.${note.name}.sloth.tmp`, 'utf8') <= 255)
  }
  const reordered = { ...next, notes: [...next.notes].reverse() }
  assert.strictEqual(reconcileHeadingNames(reordered), reordered)
})

test('coloring a heading keeps its readable file name', () => {
  assert.equal(headingFileName('# <span style="color:#e76565">Meu título</span>'), 'Meu título.md')
})

test('names and previews skip the YAML block', async () => {
  const { headingFileName } = await import('./notes.js')
  const { notePreview } = await import('./note-title.js')
  const body = '---\n# comentário\ntitulo: x\n---\n# Meu projeto\n\nPrimeira linha.'
  assert.equal(headingFileName(body), 'Meu projeto.md')
  assert.equal(notePreview(body), 'Primeira linha.')
})

test('sync conflict marker headings never rename a note file', () => {
  assert.equal(
    headingFileName('# **Conflito de sincronização — versão deste aparelho:**\n# Real'),
    null,
  )
  assert.equal(headingFileName('# **Sync conflict — this device:**\n# Real'), null)
  const doc = {
    notes: [
      {
        id: 'a',
        name: 'Prompts.md',
        body: '# **Conflito de sincronização — versão deste aparelho:**\n# Prompts',
        revision: 0,
      },
    ],
  }
  assert.strictEqual(reconcileHeadingNames(doc), doc)
})
