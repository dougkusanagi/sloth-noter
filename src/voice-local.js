import { get, getMany, setMany } from 'idb-keyval'

import { withAiMemory } from './ai-memory.js'
import { speechSegments } from './voice-segments.js'
import { platform } from './platform.js'

const speechKeys = ['encoder', 'decoder', 'vocab']
const VOICE_MODEL_BASE = 'https://huggingface.co/ysdede/parakeet-tdt-0.6b-v3-onnx/resolve/main/'
const VOICE_MODEL_FILES = [
  ['voice-encoder', 'encoder-model.int8.onnx'],
  ['voice-decoder', 'decoder_joint-model.int8.onnx'],
  ['voice-vocab', 'vocab.txt'],
]

export async function downloadVoiceModels(onProgress, signal) {
  const existing = await voiceFiles()
  const missing = VOICE_MODEL_FILES.filter((_, index) => !existing[index])
  if (!missing.length) return

  let completed = 0
  const totalFiles = missing.length
  const entries = []

  for (const [key, filename] of missing) {
    const response = await fetch(VOICE_MODEL_BASE + filename, { signal })
    if (!response.ok) throw Error(`download_failed_${response.status}`)
    const totalBytes = Number(response.headers.get('content-length') || 0)
    let received = 0
    const body =
      response.body && typeof TransformStream !== 'undefined'
        ? new Response(
            response.body.pipeThrough(
              new TransformStream({
                transform(chunk, controller) {
                  received += chunk.byteLength
                  onProgress?.({
                    step: completed + 1,
                    totalSteps: totalFiles,
                    downloaded: received,
                    total: totalBytes,
                  })
                  controller.enqueue(chunk)
                },
              }),
            ),
          )
        : response
    const blob = await body.blob()
    signal?.throwIfAborted()
    entries.push([key, new File([blob], filename)])
    completed += 1
  }

  if (entries.some(([key]) => key !== 'voice-qwen')) entries.push(['voice-native-cache', null])
  await setMany(entries)
}

export async function importLocalModels(files, allowGguf) {
  const entries = []
  for (const file of files) {
    const name = file.name.toLowerCase()
    const key = name.endsWith('.onnx')
      ? speechKeys.slice(0, 2).find((k) => name.startsWith(k))
      : name === 'vocab.txt'
        ? 'vocab'
        : allowGguf && name.endsWith('.gguf')
          ? 'qwen'
          : null
    if (!key || !file.size || (key === 'qwen' && (await file.slice(0, 4).text()) !== 'GGUF')) {
      throw Error('Confira os arquivos selecionados.')
    }
    entries.push(['voice-' + key, file])
  }
  if (entries.some(([key]) => key !== 'voice-qwen')) entries.push(['voice-native-cache', null])
  await setMany(entries)
}

export async function voiceFiles() {
  return getMany([...speechKeys, 'qwen'].map((k) => 'voice-' + k))
}

/**
 * Records mono 16kHz PCM directly from the microphone using Web Audio API,
 * avoiding MediaRecorder/decodeAudioData codec hangs in WebKitGTK.
 */
export async function startPcmRecorder(onSegment) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('unavailable'), { name: 'UnavailableError' })
  }
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
  } catch (err) {
    if (err?.name === 'OverconstrainedError') {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } else {
      throw err
    }
  }

  let context, source, processor
  function release() {
    stream.getTracks().forEach((track) => track.stop())
    if (processor) processor.onaudioprocess = null
    processor?.disconnect()
    source?.disconnect()
    return context?.close().catch(() => {})
  }

  try {
    context = new AudioContext({ sampleRate: 16000 })
    if (context.state === 'suspended') await context.resume()
    source = context.createMediaStreamSource(stream)
    processor = context.createScriptProcessor(4096, 1, 1)
    const sampleRate = context.sampleRate || 16000
    const segments = speechSegments(sampleRate, onSegment)
    processor.onaudioprocess = (event) => segments.push(event.inputBuffer.getChannelData(0))
    source.connect(processor)
    processor.connect(context.destination)

    let stopped = false
    return {
      async stop() {
        if (stopped) return
        stopped = true
        await release()
        segments.finish()
      },
      cancel() {
        if (stopped) return
        stopped = true
        void release()
      },
    }
  } catch (error) {
    await release()
    throw error
  }
}

// Native cache is restricted to the known Parakeet export. Other imports
// keep their existing WASM path. Copy in bounded binary messages, never JSON.
async function prepareNative(files, signal) {
  if (!window.__TAURI_INTERNALS__ || platform === 'mobile') return null
  if (![652183999, 18202004, 102132].every((size, i) => files[i]?.size === size)) return null
  const { invoke } = await import('@tauri-apps/api/core')
  const version = files.slice(0, 3).map((f) => [f.name, f.lastModified, f.size])
  const key = JSON.stringify(version)
  if ((await get('voice-native-cache')) !== key || !(await invoke('voice_ready'))) {
    const chunk = 4 * 1024 * 1024
    for (const [index, file] of files.slice(0, 3).entries()) {
      for (let offset = 0; offset < file.size; offset += chunk) {
        signal.throwIfAborted()
        const bytes = await file.slice(offset, offset + chunk).arrayBuffer()
        try {
          await invoke('voice_cache', bytes, {
            headers: { 'x-index': String(index), 'x-offset': String(offset) },
          })
        } catch (error) {
          if (String(error) === 'incompatible_voice_model') return null
          throw error
        }
      }
    }
    await setMany([['voice-native-cache', key]])
  }
  return invoke
}

export function createDictation(files, signal, onStage) {
  let engine
  const results = []
  let failure
  let pending = Promise.resolve()
  function enqueue(pcm) {
    pending = pending
      .then(async () => {
        if (failure || signal.aborted) return
        const text = await withAiMemory(async () => {
          signal.throwIfAborted()
          engine ??= prepareNative(files, signal)
          const invoke = await engine
          signal.throwIfAborted()
          if (!invoke) return transcribe(pcm, onStage, signal, files)
          const { JsPreprocessor } = await import('parakeet.js/mel')
          const { features } = new JsPreprocessor().process(pcm)
          signal.throwIfAborted()
          return invoke('voice_decode', features.buffer)
        })
        if (text) results.push(text)
      })
      .catch((error) => {
        failure = error
      })
  }
  return {
    enqueue,
    async finish() {
      await pending
      signal.throwIfAborted()
      if (failure) throw failure
      if (!results.length) throw Error('empty_audio')
      return results.join(' ')
    },
  }
}

// A dedicated worker owns the WASM heap for exactly one speech segment.
export async function transcribe(pcm, onStage, signal, files) {
  signal.throwIfAborted()
  if (pcm.length < 1600) throw Error('empty_audio')
  onStage('Carregando voz offline…')
  const worker = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' })
  let abort
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort)
      worker.onerror = worker.onmessageerror = () => reject(Error('voice_worker_failed'))
      worker.onmessage = ({ data }) => {
        if (data.stage) onStage(data.stage)
        else if (data.error) reject(Error(data.error))
        else resolve(data.text)
      }
      worker.postMessage({ pcm, files: files.slice(0, 3) }, [pcm.buffer])
    })
  } finally {
    signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}

export async function formatVoice(text) {
  return runWasmQwen(
    text,
    'Responda só com o conteúdo da nota em português. Para pedidos de tarefas remova o comando e use - [ ] seguido da tarefa. Preserve nomes, datas e valores.',
  )
}

export function runWasmQwen(text, instruction) {
  return withAiMemory(() => generateText(text, instruction))
}

async function generateText(text, instruction) {
  const file = await get('voice-qwen')
  if (!file) throw Error('missing_gguf')
  const [{ Wllama }, wasm] = await Promise.all([
    import('@wllama/wllama'),
    import('@wllama/wllama/esm/wasm/wllama.wasm?url'),
  ])
  const engine = new Wllama({ default: new URL(wasm.default, location.href).href })
  try {
    await engine.loadModel([file], { n_ctx: 1024, n_threads: 1 })
    const response = await engine.createChatCompletion({
      messages: [
        {
          role: 'system',
          content: instruction,
        },
        { role: 'user', content: text },
      ],
      temperature: 0.1,
      max_tokens: 256,
      chat_template_kwargs: { enable_thinking: false },
    })
    const content = response.choices[0].message.content.trim()
    if (!content || /<\/?think>/.test(content) || response.choices[0].finish_reason === 'length')
      throw Error()
    return content
  } finally {
    await engine.exit()
  }
}
