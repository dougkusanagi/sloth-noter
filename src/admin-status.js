// What the admin panel concludes from the server's numbers (ADR 0068). No text and no React here.
const DAY = 86_400_000
const RECENT = 15 * 60_000

/** The database answers in UTC without saying so (`2026-12-24 10:00:00`). */
export function serverDate(text) {
  if (!text) return null
  const iso = /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(text) ? `${text.replace(' ', 'T')}Z` : text
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Whole days between two dates on this device's calendar: 0 is today, 1 is yesterday. */
export function daysSince(date, now = Date.now()) {
  const midnight = (value) => new Date(value).setHours(0, 0, 0, 0)
  return Math.max(0, Math.round((midnight(now) - midnight(date)) / DAY))
}

/** `used`, `expired`, or `pending` with the days left (0: less than one; null: no deadline). */
export function inviteState(invite, now = Date.now()) {
  if (invite.usedAt) return { state: 'used' }
  const deadline = serverDate(invite.expiresAt)
  if (!deadline) return { state: 'pending', days: null }
  const left = deadline.getTime() - now
  if (left <= 0) return { state: 'expired' }
  return { state: 'pending', days: left < DAY ? 0 : Math.round(left / DAY) }
}

/** Every limit of the free plan the server can measure, the closest to its end first. */
export function quotas({ r2 = {}, d1 = {}, limits = {}, cloudflare } = {}) {
  const today = cloudflare?.today
  return [
    ['r2Storage', r2.bytes, limits.r2Bytes, 'bytes'],
    ['r2Writes', r2.writes, limits.r2Writes, 'count'],
    ['r2Reads', r2.reads, limits.r2Reads, 'count'],
    ['d1Storage', d1.bytes, limits.d1Bytes, 'bytes'],
    ...(today
      ? [
          ['d1WritesDay', today.d1RowsWritten, limits.d1WritesPerDay, 'count'],
          ['d1ReadsDay', today.d1RowsRead, limits.d1ReadsPerDay, 'count'],
          ['workerReqDay', today.workerRequests, limits.workerRequestsPerDay, 'count'],
        ]
      : []),
  ]
    .filter(([, , limit]) => limit > 0)
    .map(([id, used, limit, unit]) => {
      const pct = (Number(used ?? 0) / limit) * 100
      return { id, used: Number(used ?? 0), limit, unit, pct, state: quotaState(pct) }
    })
    .sort((a, b) => b.pct - a.pct)
}

const quotaState = (pct) => (pct >= 85 ? 'danger' : pct >= 70 ? 'warn' : 'ok')

/** One failure in a busy hour is noise; a few, or a visible share of the traffic, are not. */
function errorState(errors, requests) {
  const share = errors / Math.max(errors, requests, 1)
  if (errors >= 5 && share >= 0.1) return 'danger'
  return errors >= 5 || share >= 0.01 ? 'warn' : 'ok'
}

/**
 * The overall state and what asks for action. Refusals such as a wrong password (401) or an
 * edit conflict (409) are normal and never count as a failure of the server.
 */
export function adminStatus(data, now = Date.now()) {
  const alerts = []
  const recent = (data.telemetry?.minutes ?? []).filter(
    (minute) => minute.at > now - RECENT - 60_000,
  )
  const sum = (key) => recent.reduce((total, minute) => total + (minute[key] ?? 0), 0)
  const errors = sum('serverErrors')
  const requests = sum('requests')
  if (errors) alerts.push({ id: 'errors', state: errorState(errors, requests), errors, requests })

  const today = data.cloudflare?.today
  if (today?.workerErrors)
    alerts.push({
      id: 'errorsToday',
      state: errorState(today.workerErrors, today.workerRequests),
      errors: today.workerErrors,
      requests: today.workerRequests,
    })
  for (const quota of quotas(data)) alerts.push({ ...quota, id: 'quota', quota: quota.id })

  // Without these the server's errors and three daily limits are unknown: not "all fine".
  if (!today)
    alerts.push({
      id: data.cloudflareStatus === 'failed' ? 'cloudflareFailed' : 'cloudflareMissing',
      state: 'incomplete',
    })
  if (data.settings?.signupsPaused) alerts.push({ id: 'signupsPaused', state: 'info' })

  const shown = alerts.filter((alert) => alert.state !== 'ok')
  const state =
    ['danger', 'warn', 'incomplete'].find((level) =>
      shown.some((alert) => alert.state === level),
    ) ?? 'ok'
  return { state, alerts: shown }
}
