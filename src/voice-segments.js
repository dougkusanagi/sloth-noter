export const RECORD_SECONDS = 30

// Analyze 20 ms frames. Retain a little context around speech and prefer a
// quiet boundary over splitting a word when someone speaks continuously.
export function speechSegments(rate, emit) {
  const audio = new Float32Array(rate * RECORD_SECONDS)
  const frame = Math.round(rate * 0.02)
  let length = 0,
    cursor = 0,
    start = -1,
    lastVoice = 0,
    boundary = 0,
    voiced = 0
  let quietest = Infinity,
    split = 0

  function flush(end) {
    if (start >= 0 && voiced >= 3) {
      const size = Math.floor(((end - start) * 16000) / rate)
      const pcm = new Float32Array(size)
      for (let i = 0; i < size; i++) {
        const pos = start + (i * rate) / 16000
        const at = Math.floor(pos)
        pcm[i] = audio[at] + (audio[Math.min(end - 1, at + 1)] - audio[at]) * (pos - at)
      }
      emit(pcm)
    }
    boundary = end
    start = -1
    voiced = 0
    quietest = Infinity
  }

  function scan(final) {
    while (cursor + frame <= length || (final && cursor < length)) {
      const end = Math.min(cursor + frame, length)
      let energy = 0
      for (let i = cursor; i < end; i++) energy += audio[i] * audio[i]
      energy /= end - cursor
      if (energy > 0.003 ** 2) {
        if (start < 0) start = Math.max(boundary, cursor - 8 * frame)
        lastVoice = end
        voiced++
      }
      cursor = end
      if (start < 0) continue
      if (cursor - lastVoice >= 22 * frame) {
        flush(lastVoice + 8 * frame)
      } else if (cursor - start >= 6 * rate) {
        if (energy < quietest) {
          quietest = energy
          split = cursor
        }
        if (cursor - start >= 8 * rate) {
          flush(split)
          // Revisit the remaining frames so no speech is dropped.
          cursor = split
        }
      }
    }
  }
  return {
    push(input) {
      const part = input.subarray(0, audio.length - length)
      audio.set(part, length)
      length += part.length
      scan(false)
    },
    finish() {
      scan(true)
      if (start >= 0) flush(Math.min(length, lastVoice + 8 * frame))
    },
  }
}
