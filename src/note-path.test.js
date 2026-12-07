import test from 'node:test'
import assert from 'node:assert/strict'
import { notePath } from './note-path.js'

test('returns external file path verbatim when present', () => {
  const note = {
    id: '1',
    name: 'rascunho.md',
    group: 'Projetos',
    external: { path: '/home/usuario/docs/rascunho.md' },
  }
  assert.equal(
    notePath(note, { vaultPath: '/home/usuario/notas', groups: ['Projetos'] }),
    '/home/usuario/docs/rascunho.md',
  )
})

test('joins vault path and file name preserving platform separator', () => {
  const note = { id: '2', name: 'Planejamento.md', group: 'Projetos' }
  assert.equal(
    notePath(note, { vaultPath: '/home/usuario/Notas/', groups: ['Projetos'] }),
    '/home/usuario/Notas/Planejamento.md',
  )
  assert.equal(
    notePath(note, { vaultPath: 'C:\\Users\\ana\\Notas\\', groups: ['Projetos'] }),
    'C:\\Users\\ana\\Notas\\Planejamento.md',
  )
})

test('uses logical group/name path when stored internally without a vault', () => {
  const note = { id: '3', name: 'Planejamento.md', group: 'Projetos' }
  assert.equal(notePath(note, { groups: ['Projetos'] }), 'Projetos/Planejamento.md')
  assert.equal(notePath(note, { groups: ['Outra'] }), 'Planejamento.md')
  assert.equal(notePath({ id: '4', name: 'Solta.md' }, { groups: ['Projetos'] }), 'Solta.md')
})
