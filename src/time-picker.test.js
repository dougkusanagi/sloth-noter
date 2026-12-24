import test from 'node:test'
import assert from 'node:assert/strict'
import { dialPoint, dialValue, parseTime, wheelSteps } from './editor/time-picker.js'

test('every number of the clock face is found again at its own place', () => {
  for (const [unit, count] of [
    ['hour', 24],
    ['minute', 60],
  ])
    for (let value = 0; value < count; value++) {
      const { x, y } = dialPoint(unit, value)
      assert.equal(dialValue(unit, x, y), value, `${unit} ${value}`)
    }
})

test('a click on the minutes goes to the nearest multiple of five, also across the top', () => {
  const near = (minute) =>
    dialValue('minute', dialPoint('minute', minute).x, dialPoint('minute', minute).y, 5)
  assert.equal(near(32), 30)
  assert.equal(near(33), 35)
  assert.equal(near(58), 0)
})

test('a wheel turns by the shorter side', () => {
  assert.equal(wheelSteps(23, 1, 24), 2)
  assert.equal(wheelSteps(1, 23, 24), -2)
  assert.equal(wheelSteps(55, 5, 60), 10)
  assert.equal(wheelSteps(7, 7, 24), 0)
})

test('times are read with or without a separator', () => {
  for (const [text, time] of [
    ['9', '09:00'],
    ['930', '09:30'],
    ['1430', '14:30'],
    ['9h30', '09:30'],
    ['24:00', null],
    ['9h75', null],
    ['abc', null],
  ])
    assert.equal(parseTime(text), time, text)
})
