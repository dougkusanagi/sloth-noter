import test from 'node:test'
import assert from 'node:assert/strict'
import { noteIcon, noteTitleImage, setNoteIcon } from './note-icon.js'

test('noteIcon reads the emoji at the start of the title, after the properties', () => {
  assert.equal(noteIcon('# 🌱 Horta\n\nTexto'), '🌱')
  assert.equal(noteIcon('---\ntipo: tarefas\n---\n# 👩🏽‍💻 Código\n'), '👩🏽‍💻')
  assert.equal(noteIcon('# 🇧🇷 Viagem\n'), '🇧🇷')
  assert.equal(noteIcon('# Horta 🌱\n'), null)
  assert.equal(noteIcon('# 2026 metas\n'), null)
  assert.equal(noteIcon('Texto\n# 🌱 Depois\n'), null)
})

test('noteTitleImage reads an inline image placed before the H1 title', () => {
  assert.deepEqual(noteTitleImage('# ![logo.png](assets/logo.png) Loja Online\n\nCorpo'), {
    src: 'assets/logo.png',
    alt: 'logo.png',
    title: '',
  })
  assert.deepEqual(
    noteTitleImage('---\ntipo: projeto\n---\n# ![Foto](<assets/minha foto.png>) Projeto\n'),
    {
      src: 'assets/minha foto.png',
      alt: 'Foto',
      title: '',
    },
  )
  assert.equal(noteTitleImage('# Loja ![logo](assets/logo.png)\n'), null)
  assert.equal(noteTitleImage('# Loja\n\n![logo](assets/logo.png)\n'), null)
  assert.equal(noteTitleImage('Texto\n# ![logo](assets/logo.png) Depois\n'), null)
})

test('setNoteIcon adds, replaces and removes emoji or image icons without touching the rest', () => {
  assert.equal(setNoteIcon('# Horta\n\nTexto', '🌱'), '# 🌱 Horta\n\nTexto')
  assert.equal(setNoteIcon('# 🌱 Horta\n', '🌻'), '# 🌻 Horta\n')
  assert.equal(setNoteIcon('# 🌱 Horta\n', null), '# Horta\n')
  assert.equal(
    setNoteIcon('# Loja Online\n\nItens', { name: 'loja.png', src: 'assets/loja.png' }),
    '# ![loja.png](assets/loja.png) Loja Online\n\nItens',
  )
  assert.equal(
    setNoteIcon('# 🌱 Loja Online\n', { name: 'minha loja.png', src: 'assets/minha loja.png' }),
    '# ![minha loja.png](<assets/minha loja.png>) Loja Online\n',
  )
  assert.equal(
    setNoteIcon('# ![loja.png](assets/loja.png) Loja Online\n', '🏪'),
    '# 🏪 Loja Online\n',
  )
  assert.equal(setNoteIcon('# ![loja.png](assets/loja.png) Loja Online\n', null), '# Loja Online\n')
  assert.equal(setNoteIcon('---\na: 1\n---\n# Horta\r\nx', '🌱'), '---\na: 1\n---\n# 🌱 Horta\r\nx')
  assert.equal(setNoteIcon('# \n', '🌱'), '# 🌱 \n')
  assert.equal(setNoteIcon('# 🌱 \n', null), '# \n')
  assert.equal(setNoteIcon('Sem título\n', '🌱'), 'Sem título\n')
})
