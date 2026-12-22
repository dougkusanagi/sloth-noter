import assert from 'node:assert/strict'
import test from 'node:test'
import { tableToList } from './table-to-list.js'

const convert = (text, options) => tableToList(text.split('\n'), options)?.join('\n')

test('each row becomes an item and the header a bold line', () => {
  assert.equal(
    convert(
      '| Tarefa | Quem | Dia |\n| --- | :-: | --: |\n| Pousada | Ana | sexta |\n| Café | Léo | |',
    ),
    '**Tarefa** — **Quem** — **Dia**\n\n- Pousada — Ana — sexta\n- Café — Léo',
  )
})

test('a made-up header is dropped, a hidden header is an ordinary row', () => {
  assert.equal(convert('| Item | Detalhes |\n| --- | --- |\n| Hora | 12:30 |'), '- Hora — 12:30')
  assert.equal(
    convert('| A | B |\n| --- | --- |\n| C | D |', { headerRow: false }),
    '- A — B\n- C — D',
  )
})

test('an empty column in the middle keeps its place and empty rows disappear', () => {
  assert.equal(
    convert('| Item | Detalhes | Coluna 3 |\n| --- | --- | --- |\n| A | | C |\n| | | |'),
    '- A —  — C',
  )
})

test('an empty table leaves one empty item to type in', () => {
  assert.equal(convert('|  |  |\n| --- | --- |\n|  |  |'), '- ')
})

test('tasks, line breaks, pipes and links survive', () => {
  assert.equal(
    convert(
      '| Item | Detalhes |\n| --- | --- |\n| [x] Mala | a \\| b |\n| - [ ] Rota | [mapa](https://e.com) |\n| Casa | - [ ] luz<br>- [x] gás |\n| Um<br>dois | três |',
    ),
    [
      '- [x] Mala — a | b',
      '- [ ] Rota — [mapa](https://e.com)',
      '- Casa',
      '    - [ ] luz',
      '    - [x] gás',
      '- Um — três',
      '    - dois',
    ].join('\n'),
  )
})

test('text that looks like a marker stays text', () => {
  assert.equal(
    convert('| Item | Detalhes |\n| --- | --- |\n| 1. | Um |\n| # | Dois |\n| -5 | Três |'),
    '- 1\\. — Um\n- \\# — Dois\n- -5 — Três',
  )
})

test('formula results replace the formulas and other text is not a table', () => {
  assert.equal(
    convert('| Item | Detalhes |\n| --- | --- |\n| Total | =1+1 |', {
      valueAt: (row, column) => (row === 1 && column === 1 ? '2' : null),
    }),
    '- Total — 2',
  )
  assert.equal(convert('texto\noutro'), undefined)
})
