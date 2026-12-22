import { expect, test } from '@playwright/test'

test('ditado ignora acionamentos repetidos e encerra a transcrição cancelada', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const { importLocalModels } = await import('/src/voice-local.js')
    await importLocalModels(
      ['encoder.onnx', 'decoder.onnx', 'vocab.txt'].map((name) => new File(['test'], name)),
    )
    window.stats = { recordings: 0, stops: 0, workers: 0, samples: 0 }
    navigator.mediaDevices.getUserMedia = async () => {
      window.stats.recordings++
      return { getTracks: () => [{ stop: () => window.stats.stops++ }] }
    }
    window.AudioContext = class {
      sampleRate = 16000
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} }
      }
      createScriptProcessor() {
        return {
          connect() {
            const block = new Float32Array(4096).fill(0.05)
            for (let i = 0; i < 150; i++)
              this.onaudioprocess({ inputBuffer: { getChannelData: () => block } })
          },
          disconnect() {},
        }
      }
      async close() {}
    }
    window.Worker = class {
      constructor() {
        window.stats.workers++
      }
      postMessage({ pcm }) {
        window.stats.samples = pcm.length
      }
      terminate() {
        window.stats.workers--
      }
    }
  })
  const trigger = () =>
    page.evaluate(() => {
      for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('sloth:dictate'))
    })
  for (let n = 1; n <= 3; n++) {
    await trigger()
    await page.getByRole('button', { name: /Parar/ }).click()
    await expect.poll(() => page.evaluate(() => window.stats.workers)).toBe(1)
    await trigger()
    await page.getByLabel('Cancelar transcrição').click()
    await expect
      .poll(() => page.evaluate(() => window.stats))
      .toEqual({ recordings: n, stops: n, workers: 0, samples: 96000 })
  }
})

test('transcrição carrega o runtime local e encerra o worker se o modelo falhar', async ({
  page,
}) => {
  await page.goto('/')
  const requests = []
  page.on('request', (request) => requests.push(request.url()))
  const message = await page.evaluate(async () => {
    const { transcribe } = await import('/src/voice-local.js')
    const files = ['encoder.onnx', 'decoder.onnx', 'vocab.txt'].map(
      (name) => new File(['invalid'], name),
    )
    try {
      await transcribe(new Float32Array(16000), () => {}, new AbortController().signal, files)
    } catch (error) {
      return error.message
    }
  })
  expect(message).toMatch(/protobuf|model|onnx|graph/i)
  expect(requests.some((url) => url.includes('jsdelivr'))).toBe(false)
  expect(requests.some((url) => url.includes('.wasm') && !url.includes('?url'))).toBe(true)
  await expect.poll(() => page.workers().length).toBe(0)
})

test('pausas disparam a transcrição em ordem e silêncio não carrega modelo', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { createDictation } = await import('/src/voice-local.js')
    const { speechSegments } = await import('/src/voice-segments.js')
    const trace = []
    window.Worker = class {
      postMessage({ pcm }) {
        const text = pcm.some((value) => value > 0) ? 'Comprar café.' : 'Revisar o relatório.'
        trace.push(text)
        setTimeout(() => this.onmessage({ data: { text } }), 10)
      }
      terminate() {
        trace.push('released')
      }
    }
    const begin = () => createDictation([], new AbortController().signal, () => {})
    const quiet = begin()
    const silence = new Float32Array(16000)
    const detector = speechSegments(16000, quiet.enqueue)
    detector.push(silence)
    detector.finish()
    const error = await quiet.finish().catch((e) => e.message)
    const job = begin()
    const audio = speechSegments(16000, job.enqueue)
    audio.push(new Float32Array(16000).fill(0.05))
    audio.push(silence)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const started = trace.length > 0
    audio.push(new Float32Array(16000).fill(-0.05))
    audio.finish()
    return { started, error, text: await job.finish(), trace }
  })
  expect(result).toEqual({
    started: true,
    error: 'empty_audio',
    text: 'Comprar café. Revisar o relatório.',
    trace: ['Comprar café.', 'released', 'Revisar o relatório.', 'released'],
  })
})
