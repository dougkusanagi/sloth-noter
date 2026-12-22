import { tableToList } from './table-to-list.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  runLocalAiTransform as run,
  summaryTarget,
  tableRows,
  localUrl,
  listAt,
} from './local-ai-session.js'
import { noteCover } from './note-cover.js'

test('summary only replaces the unchanged generated description, including notes with covers', () => {
  for (const body of [
    '# A\nTexto\nMais',
    '---\na: 1\n---\n# A\n\nTexto',
    '# A\n\n![Foto](capa.png "sloth:cover")\n\nTexto',
  ]) {
    const { from, to, suffix, source } = summaryTarget(body)
    assert.match(source, /^Texto/)
    assert.equal(from, to)
    const result = body.slice(0, from) + 'Resumo' + suffix + body.slice(to)
    assert.ok(result.includes('Texto'))
    if (body.includes('cover')) assert.ok(noteCover(result))
    const next = summaryTarget(result, 'Resumo')
    assert.equal(result.slice(next.from, next.to), 'Resumo')
    const edited = summaryTarget(result, 'Outra frase')
    assert.equal(edited.from, edited.to)
  }
  assert.equal(summaryTarget('# Nota\n'), null)
})
test('table preserves negative numbers, internal empty cells, time and URLs', async () => {
  const { text } = await run('to-table', '-15\nA||C\nHora: 12:30\nhttps://example.org', {
    offline: true,
  })
  assert.deepEqual(tableRows(text).slice(1), [
    ['-15', '', ''],
    ['A', '', 'C'],
    ['Hora', '12:30', ''],
    ['https://example.org', '', ''],
  ])
  assert.throws(() => tableRows('apenas texto'))
  assert.throws(() => tableRows('| A | B |\n|---|---|\n| x |\n'))
})
test('a list made from a table goes back to the same table without a model', async () => {
  const table =
    '| Item | Detalhes | Coluna 3 |\n| --- | --- | --- |\n| Pousada | Ana | sexta: 12:30 |\n| Café |  | sábado |'
  const list = tableToList(table.split('\n')).join('\n')
  assert.equal(list, '- Pousada — Ana — sexta: 12:30\n- Café —  — sábado')
  assert.equal((await run('to-table', list, { offline: true })).text, table)
})
test('reorder moves whole list items and never touches surrounding Markdown', async () => {
  const list = '- [ ] Casa\n  - Filho\n    continuação\n- [x] Feira #urgente'
  const body = '# A\n\n' + list + '\n\nDepois'
  const { position: p } = listAt(body, body.indexOf('Filho'))
  assert.equal(body.slice(p.start.offset, p.end.offset), list)
  assert.equal(
    (await run('reorder-list', list, { offline: true })).text,
    '- [x] Feira #urgente\n- [ ] Casa\n  - Filho\n    continuação',
  )
  assert.equal(
    (await run('reorder-list', '1. B\n2. A', { offline: true, criterion: 'alphabetical' })).text,
    '1. A\n2. B',
  )
  assert.equal(
    (await run('reorder-list', '- B\n- A 📅 2026-01-01', { offline: true, criterion: 'deadline' }))
      .text,
    '- A 📅 2026-01-01\n- B',
  )
  assert.equal(listAt(body, 0), undefined)
})
test('only loopback endpoints can receive notes', () => {
  for (const value of [
    'https://example.org',
    'https://localhost.example.com',
    'file:///tmp/a',
    'http://user@localhost',
  ])
    assert.throws(() => localUrl(value))
  assert.equal(localUrl('http://127.0.0.1:11434/v1/chat/completions').port, '11434')
})
