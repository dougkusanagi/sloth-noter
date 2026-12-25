import test from 'node:test'
import assert from 'node:assert/strict'
import postcss from 'postcss'
import { touchHover } from '../touch-hover.js'

const same = (css, expected) =>
  assert.equal(
    postcss([touchHover()]).process(css, { from: undefined }).css.replace(/\s/g, ''),
    expected.replace(/\s/g, ''),
  )

test('hover styles apply only where the pointer can hover', () => {
  same('.a:hover { top: 0 }', '@media not (hover: none) { .a:hover { top: 0 } }')
})

test('the other states of the same rule keep working on touch screens', () => {
  same(
    '.a:hover, .a:focus-visible { top: 0 }',
    '.a:focus-visible { top: 0 } @media not (hover: none) { .a:hover { top: 0 } }',
  )
  same(
    '.a:is(:hover, :focus-visible) { top: 0 }',
    `.a:is(:focus-visible) { top: 0 }
    @media not (hover: none) { .a:is(:hover, :focus-visible) { top: 0 } }`,
  )
})

test('rules about not hovering and rules already limited stay as they are', () => {
  for (const css of ['.a:not(:hover) { top: 0 }', '@media (hover: hover) { .a:hover { top: 0 } }'])
    same(css, css)
})
