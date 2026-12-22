import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeCell,
  encodeCell,
  parseTsv,
  rangeCells,
  sortTableRows,
  tableClearCells,
  tableToggleCellsWrap,
  tableValues,
  tableWriteCells,
  toTsv,
} from './table-sheet.js'

const lines = ['| A | B |', '| --- | --- |', '| 1 | 2 |']

test('cells decode to editable text and encode back to one Markdown line', () => {
  assert.equal(decodeCell('- [ ] a<br>- [x] b \\| c'), '- [ ] a\n- [x] b | c')
  assert.equal(encodeCell('- [ ] a\n- [x] b | c'), '- [ ] a<br>- [x] b \\| c')
  assert.equal(encodeCell('a||b'), 'a\\|\\|b')
  assert.equal(encodeCell('x \\| y'), 'x \\| y')
  assert.equal(encodeCell('  texto  \r\n'), 'texto')
})

test('writing cells grows the table when needed', () => {
  assert.deepEqual(tableWriteCells(lines, 1, 1, [['9']]), [
    '| A | B |',
    '| --- | --- |',
    '| 1 | 9 |',
  ])
  const grown = tableWriteCells(lines, 1, 1, [
    ['x', 'y'],
    ['z', ''],
  ])
  assert.deepEqual(tableValues(grown), [
    ['A', 'B', ''],
    ['1', 'x', 'y'],
    ['', 'z', ''],
  ])
  assert.equal(grown[1], '| --- | --- | --- |')
})

test('clearing and wrapping act on every cell of a range', () => {
  const range = { anchor: { row: 1, column: 0 }, head: { row: 0, column: 1 } }
  assert.deepEqual(rangeCells(range).length, 4)
  assert.deepEqual(tableValues(tableClearCells(lines, range)), [
    ['', ''],
    ['', ''],
  ])
  const bold = tableToggleCellsWrap(lines, range, '**')
  assert.deepEqual(tableValues(bold), [
    ['**A**', '**B**'],
    ['**1**', '**2**'],
  ])
  assert.deepEqual(tableValues(tableToggleCellsWrap(bold, range, '**')), tableValues(lines))
  const tasks = ['| A |', '| --- |', '| - [ ] um<br>- [x] dois |']
  const one = { anchor: { row: 1, column: 0 }, head: { row: 1, column: 0 } }
  assert.deepEqual(tableValues(tableToggleCellsWrap(tasks, one, '**'))[1], [
    '- [ ] **um**<br>- [x] **dois**',
  ])
})

test('TSV round trips quotes, tabs and line breaks', () => {
  const rows = [
    ['a', 'b\tc'],
    ['linha\nnova', 'diz "oi"'],
  ]
  assert.deepEqual(parseTsv(toTsv(rows)), rows)
  assert.deepEqual(parseTsv('1\t2\n3\t4\n'), [
    ['1', '2'],
    ['3', '4'],
  ])
  assert.deepEqual(parseTsv('só um'), [['só um']])
})

const flags = {
  headerRow: true,
  colors: { '1:0': 'blue' },
  textColors: {},
  halign: {},
  valign: {},
  heights: [32, 40, 50],
}
test('sorting by numeric formula moves styles and translates relative references', () => {
  const data = [...lines.slice(0, 2), '| 112 | =A2+$A$1 |', '| 9 | =A3+$A$1 |', '|  |  |']
  data[0] = '| 1 | Total |'
  const sorted = sortTableRows(data, flags, 1, 1, 'pt-BR')
  assert.deepEqual(sorted.lines, [
    data[0],
    data[1],
    '| 9 | =A2+$A$1 |',
    '| 112 | =A3+$A$1 |',
    data[4],
  ])
  assert.deepEqual(sorted.flags.colors, { '2:0': 'blue' })
  assert.deepEqual(sorted.flags.heights, [32, 50, 40, 0])
})
test('descending text sort includes the first row without a header, keeps ties stable and blanks last', () => {
  const data = ['| 1 | `Água` |', lines[1], '| 2 |  |', '| 3 | Zebra |', '| 4 | água |']
  const sorted = sortTableRows(data, { ...flags, headerRow: false }, 1, -1, 'pt-BR')
  assert.deepEqual(sorted.lines, [data[3], data[1], data[0], data[4], data[2]])
})
