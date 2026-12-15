// Serialize WASM jobs and native IPC requests, including cancelled jobs
// whose underlying runtime has not finished releasing its memory yet.
let tail = Promise.resolve()
export function withAiMemory(task) {
  const result = tail.then(task)
  tail = result.then(
    () => {},
    () => {},
  )
  return result
}
