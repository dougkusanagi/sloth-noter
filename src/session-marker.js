// Remembers, between launches, whether the app keeps being interrupted right after opening.
// The mark holds how many launches in a row ended that way, counting the one in progress. It
// becomes "stable" once a session lasts, and a normal close removes it.
const KEY = 'sloth:session-running'
const STABLE = 'stable'
export const STABLE_AFTER = 60 * 1000

/** Launches in a row, before this one, interrupted soon after opening. */
export function earlyInterruptions(storage) {
  try {
    const count = Number((storage ?? localStorage).getItem(KEY))
    return Number.isInteger(count) && count > 0 ? count : 0
  } catch {
    return 0
  }
}

/** Marks the session as open; returns what stops the wait for it to be considered stable. */
export function markRunning(earlier = 0, storage) {
  const mark = (value) => {
    try {
      ;(storage ?? localStorage).setItem(KEY, value)
    } catch {
      /* A blocked store must not prevent opening notes. */
    }
  }
  mark(String(earlier + 1))
  const timer = setTimeout(() => mark(STABLE), STABLE_AFTER)
  return () => clearTimeout(timer)
}

export function clearSession(storage) {
  try {
    ;(storage ?? localStorage).removeItem(KEY)
  } catch {
    /* Storage may be unavailable. */
  }
}
