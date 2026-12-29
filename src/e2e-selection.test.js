import assert from 'node:assert/strict'
import test from 'node:test'
import { classGroups } from '../e2e/impact/pieces.js'

// `bun run e2e:afetados` skips a test when a changed CSS rule cannot reach it. Asking for a class the
// rule does not need would skip a test that had to run.
test('a CSS selector demands one class of each group', () => {
  assert.deepEqual(classGroups('.a.b > .c'), [['a'], ['b'], ['c']])
  assert.deepEqual(classGroups('.a:is(.b, .c:not(.x)) svg'), [['a'], ['b', 'c']])
  assert.deepEqual(classGroups('html:has(.m, .n)'), [['m', 'n']])
})

test('what a CSS selector does not demand is left out', () => {
  assert.deepEqual(classGroups('.a:not(.z):nth-child(2)::after'), [['a']])
  assert.deepEqual(classGroups(':is(.b, div)'), [])
  assert.deepEqual(classGroups(':is(:hover, .q:is(.r, .s)) .t'), [['t']])
})
