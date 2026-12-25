import test from 'node:test'
import assert from 'node:assert/strict'
import { displayName, notePreview } from './note-title.js'
import { setLanguage } from './i18n.js'

test('Markdown syntax at the start of a note name is not shown', () => {
  setLanguage('pt-BR')
  assert.equal(displayName('- [ ] Criar 2 artes.md'), 'Criar 2 artes')
  assert.equal(displayName('1. Modelista (Felipe).md'), 'Modelista (Felipe)')
  assert.equal(displayName('![[Pasted image 2026.png]].md'), 'Pasted image 2026.png')
  assert.equal(displayName('![logo.png](assets/logo.png) Loja Online.md'), 'Loja Online')
  assert.equal(displayName('# Título.md', true), 'Título.md')
  assert.equal(displayName('Opções- ✅ ❌.md'), 'Opções- ✅ ❌')
})

test('names with nothing readable fall back to a placeholder', () => {
  setLanguage('pt-BR')
  assert.equal(displayName('- [-] -.md'), 'Sem título')
  assert.equal(displayName('```.md'), 'Sem título')
  setLanguage('en')
  assert.equal(displayName('```.md'), 'Untitled')
  setLanguage('pt-BR')
})

test('the preview is the first readable line after the title, without Markdown', () => {
  assert.equal(
    notePreview('# Título\n\n**Negrito** e [link](http://x.y) aqui'),
    'Negrito e link aqui',
  )
  assert.equal(notePreview('# Título\n\n- [ ] tarefa pendente'), 'tarefa pendente')
  assert.equal(notePreview('# Título\n\n- [x] tarefa feita ✅ 2026-11-23'), 'tarefa feita')
  assert.equal(notePreview('# Título\n\n- [-] tarefa cancelada ❌ 2026-11-21'), 'tarefa cancelada')
  assert.equal(notePreview('# Só título\n\n'), '')
  assert.equal(notePreview('sem título\nsegunda'), 'sem título')
  assert.ok(notePreview(`# T\n${'a'.repeat(200)}`).endsWith('…'))
})

test('table presentation metadata stays out of the library preview', () => {
  assert.equal(
    notePreview(
      '# Projeto\n\n<!-- sloth:table colors=1:1:green widths=200,300 -->\n| Etapa | Entregas |',
    ),
    '| Etapa | Entregas |',
  )
})

test('notePreview skips a cover whose data URL is longer than the preview slice', () => {
  const cover = `![capa.webp](data:image/webp;base64,${'A'.repeat(2000)} "sloth:cover")`
  assert.equal(notePreview(`# Horta\n\n${cover}\n\nPlantar alface.`), 'Plantar alface.')
  assert.equal(
    notePreview(`# Horta\n\n![capa](assets/c.webp "sloth:cover")\n\nPlantar.`),
    'Plantar.',
  )
})

test('the library preview skips the column markers', () => {
  assert.equal(
    notePreview('# Título\n\n<!-- sloth:columns -->\n\n<!-- sloth:column -->\n\nEsquerda'),
    'Esquerda',
  )
})

test('a new note without a title is named in the active language', () => {
  setLanguage('pt-BR')
  assert.equal(displayName('new note.md'), 'Nova nota')
  assert.equal(displayName('new note (2).md'), 'Nova nota (2)')
  assert.equal(displayName('new note de teste.md'), 'new note de teste')
  setLanguage('en')
  assert.equal(displayName('new note.md'), 'New note')
})
