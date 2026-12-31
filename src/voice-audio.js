export async function capture(signal) {
  const android = window.SlothVoice
  if (android) {
    let status = android.start()
    if (status === 'permission') {
      const allowed = await new Promise((resolve) => {
        window.addEventListener('voice-permission', (e) => resolve(e.detail), {
          once: true,
          signal,
        })
        signal.addEventListener('abort', () => resolve(false), { once: true })
      })
      if (!allowed || signal.aborted) throw Error()
      status = android.start()
    }
    if (status !== 'ok') throw Error()
    signal.addEventListener('abort', () => android.cancel(), { once: true })
    return () => {
      const raw = atob(android.finish())
      return Array.from(new Int16Array(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer))
    }
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  let ctx
  const stop = () => {
    stream.getTracks().forEach((t) => t.stop())
    if (ctx && ctx.state !== 'closed') void ctx.close()
  }
  try {
    if (signal.aborted) throw Error()
    signal.addEventListener('abort', stop, { once: true })
    ctx = new AudioContext({ sampleRate: 16000 })
    await ctx.resume()
    if (signal.aborted || ctx.sampleRate !== 16000) throw Error()
    const source = ctx.createMediaStreamSource(stream)
    const node = ctx.createScriptProcessor(2048, 1, 1)
    const samples = []
    node.onaudioprocess = (e) => {
      for (const n of e.inputBuffer.getChannelData(0))
        if (samples.length < 480000) samples.push(Math.round(Math.min(1, Math.max(-1, n)) * 32767))
    }
    source.connect(node)
    node.connect(ctx.destination)
    return () => {
      node.disconnect()
      stop()
      return samples
    }
  } catch (error) {
    stop()
    throw error
  }
}

export function readAloud(text, lang, onLine, onEnd) {
  const android = window.SlothVoice
  const synth = window.speechSynthesis
  const voice = synth?.getVoices().find(
    (v) =>
      v.localService &&
      v.lang
        .replace('_', '-')
        .toLowerCase()
        .startsWith(lang === 'pt' ? 'pt-br' : 'en'),
  )
  const lines = text
    .split('\n')
    .flatMap(
      (line) => line.replace(/^#+\s*|^[-*] \[.\] /, '').match(/.{1,220}(?:\s|$)|.{1,220}/gu) || [],
    )
    .filter((l) => l.trim())
  let index = 0,
    timer,
    stopped = false
  function stop() {
    stopped = true
    clearTimeout(timer)
    if (android) android.silence()
    else synth?.cancel()
  }
  function next() {
    if (stopped) return
    if (index === lines.length) {
      stop()
      onEnd(false)
      return
    }
    const line = lines[index++]
    onLine(line)
    if (android) {
      if (!android.speak(line, lang)) {
        stop()
        onEnd(true)
        return
      }
      const poll = () => {
        if (android.speaking()) timer = setTimeout(poll, 160)
        else next()
      }
      timer = setTimeout(poll, 450)
    } else if (voice) {
      const msg = new SpeechSynthesisUtterance(line)
      msg.voice = voice
      msg.lang = voice.lang
      msg.onend = next
      msg.onerror = () => {
        if (!stopped) {
          stop()
          onEnd(true)
        }
      }
      synth.speak(msg)
    } else {
      stop()
      onEnd(true)
    }
  }
  next()
  return {
    stop,
    pause() {
      stop()
      return lines.slice(Math.max(0, index - 1)).join('\n')
    },
  }
}
