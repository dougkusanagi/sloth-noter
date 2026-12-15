import { env } from 'onnxruntime-web'
import { fromUrls } from 'parakeet.js'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url'

// Parakeet checks the runtime environment before choosing its CDN fallback.
env.wasm.wasmPaths = {
  wasm: new URL(wasm, self.location.href).href,
  mjs: new URL(mjs, self.location.href).href,
}

self.onmessage = async ({ data: { pcm, files } }) => {
  const urls = []
  try {
    for (const file of files) urls.push(URL.createObjectURL(file))
    const model = await fromUrls({
      encoderUrl: urls[0],
      decoderUrl: urls[1],
      tokenizerUrl: urls[2],
      backend: 'wasm',
      cpuThreads: 1,
      preprocessorBackend: 'js',
      nMels: 128,
    })
    self.postMessage({ stage: 'Transcrevendo…' })
    const result = await model.transcribe(pcm, 16000)
    self.postMessage({ text: result.utterance_text.trim() })
  } catch (error) {
    self.postMessage({ error: error.message || 'voice_failed' })
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url))
  }
}
