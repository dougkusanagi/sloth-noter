import test from 'node:test'
import assert from 'node:assert/strict'
import { speechSegments } from './voice-segments.js'
import { withAiMemory } from './ai-memory.js'

test('ignores silence, retains context and emits before the recording ends', () => {
  const chunks = []
  const segmenter = speechSegments(48000, (pcm) => chunks.push(pcm))
  const silence = new Float32Array(48000)
  segmenter.push(silence)
  assert.equal(chunks.length, 0)
  segmenter.push(new Float32Array(48000).fill(0.03))
  segmenter.push(silence)
  assert.equal(chunks.length, 1)
  assert.equal(chunks[0].length, Math.round(1.32 * 16000))
  segmenter.push(new Float32Array(24000).fill(-0.02))
  segmenter.finish()
  assert.equal(chunks.length, 2)
  assert.ok(chunks[1].at(-1) < 0)
})

test('continuous speech is bounded and no samples disappear across splits', () => {
  const chunks = []
  const segmenter = speechSegments(16000, (pcm) => chunks.push(pcm))
  for (let n = 0; n < 150; n++) segmenter.push(new Float32Array(4096).fill(0.04))
  assert.ok(chunks.length > 0)
  segmenter.finish()
  assert.equal(
    chunks.reduce((sum, c) => sum + c.length, 0),
    480000,
  )
  assert.ok(chunks.every((c) => c.length <= 8 * 16000))
})

test('silence and one short click never start a model', () => {
  const segmenter = speechSegments(16000, () => assert.fail('unexpected speech'))
  const samples = new Float32Array(480000)
  samples[7000] = 0.9
  segmenter.push(samples)
  segmenter.finish()
})

test('voice waits for text generation to release memory even after an error', async () => {
  const order = []
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const text = withAiMemory(async () => {
    order.push('text')
    await gate
    order.push('released')
    throw Error('test')
  })
  const voice = withAiMemory(() => order.push('voice'))
  await Promise.resolve()
  assert.deepEqual(order, ['text'])
  release()
  await assert.rejects(text)
  await voice
  assert.deepEqual(order, ['text', 'released', 'voice'])
})
