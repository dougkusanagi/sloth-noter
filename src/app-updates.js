const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000

// Start alongside the request so slow checks incur no extra delay.
export function updateFeedbackWindow() {
  return new Promise((resolve) => setTimeout(resolve, 800))
}

/** Download completion is not readiness: download() also verifies the signature. */
export async function downloadUpdate(update, onProgress) {
  let total = 0
  let downloaded = 0
  await update.download(
    (event) => {
      if (event.event === 'Started') {
        total = event.data.contentLength ?? 0
        downloaded = 0
      } else if (event.event === 'Progress') downloaded += event.data.chunkLength
      onProgress({
        verifying: event.event === 'Finished',
        percent: total > 0 ? Math.min(99, Math.floor((downloaded / total) * 100)) : null,
      })
    },
    { timeout: 300000 },
  )
}

/** Force debounced writes out and refuse to exit on any note-save failure. */
export async function saveBeforeUpdate(writer, document, history) {
  void writer.write(document)
  const failure = await writer.whenIdle()
  if (failure) throw new Error('Notes could not be saved')
  await history.flush()
  const lateFailure = await writer.whenIdle()
  if (lateFailure) throw new Error('Notes could not be saved')
}
export function scheduleUpdateChecks(check, { lastCheckedAt, checkWhileHidden = false }) {
  let timer
  function maybeCheck() {
    clearTimeout(timer)
    const elapsed = Date.now() - (lastCheckedAt.current ?? -UPDATE_CHECK_INTERVAL_MS)
    if (elapsed >= UPDATE_CHECK_INTERVAL_MS) {
      if (checkWhileHidden || document.visibilityState !== 'hidden') check()
      timer = setTimeout(maybeCheck, UPDATE_CHECK_INTERVAL_MS)
    } else {
      timer = setTimeout(maybeCheck, UPDATE_CHECK_INTERVAL_MS - elapsed)
    }
  }

  function checkOnReturn() {
    if (document.visibilityState !== 'hidden') maybeCheck()
  }

  maybeCheck()
  window.addEventListener('focus', checkOnReturn)
  document.addEventListener('visibilitychange', checkOnReturn)
  return () => {
    clearTimeout(timer)
    window.removeEventListener('focus', checkOnReturn)
    document.removeEventListener('visibilitychange', checkOnReturn)
  }
}
