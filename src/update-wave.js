/**
 * Full-screen prismatic wave triggered when an app update becomes available
 * (converging inward toward the Update button) and when installing an update
 * (expanding outward from the button across the entire window).
 *
 * Rendered on a single full-viewport 2D canvas so it works identically across
 * Linux (WebKitGTK), Windows (WebView2) and Android without WebGL/mask-image
 * clipping quirks, and skips motion under prefers-reduced-motion.
 */

let activeCleanup = null

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function isDarkTheme() {
  if (typeof document === 'undefined') return false
  const theme = document.documentElement.getAttribute('data-theme')
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  )
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/**
 * Draws a soft annular ring centered at (ox, oy) using a full-canvas radial
 * gradient whose alpha starts and ends at 0, avoiding any hard circular edge.
 */
function drawSoftRing(ctx, width, height, ox, oy, radius, halfBand, colorStops, alpha) {
  if (alpha <= 0.004 || halfBand <= 1) return
  const outer = radius + halfBand
  if (outer <= 1) return
  const inner = Math.max(0, radius - halfBand)
  const grad = ctx.createRadialGradient(ox, oy, inner, ox, oy, outer)
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)')
  for (const [stop, color] of colorStops) {
    grad.addColorStop(stop, color)
  }
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
}

/**
 * Triggers a full-screen prismatic wave centered on (x, y) viewport coordinates.
 * - `direction: 'inward'`: converges from viewport edges toward the button.
 * - `direction: 'outward'`: expands from the button across the whole window.
 * Non-blocking (`pointer-events: none`) and self-cleaning on completion.
 * Returns a Promise that resolves once the wave finishes (or immediately if skipped).
 */
export function triggerUpdateWave({ x, y, variant = 'download', direction } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve()
  if (prefersReducedMotion()) return Promise.resolve()

  activeCleanup?.()

  const resolvedDirection = direction ?? (variant === 'install' ? 'outward' : 'inward')
  const isInward = resolvedDirection === 'inward'

  const width = window.innerWidth || 1280
  const height = window.innerHeight || 800
  const originX = typeof x === 'number' && Number.isFinite(x) ? x : width - 80
  const originY = typeof y === 'number' && Number.isFinite(y) ? y : 24
  const duration = variant === 'install' ? 1350 : 1150
  const dark = isDarkTheme()

  document.documentElement.dataset.updateWave = `${variant}-${resolvedDirection}`

  const canvas = document.createElement('canvas')
  canvas.className = 'update-wave-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  let rafId = 0
  let safetyTimer = 0
  let finished = false
  let resolveWave = null
  const done = new Promise((resolve) => {
    resolveWave = resolve
  })

  const cleanup = () => {
    if (finished) return
    finished = true
    if (rafId) cancelAnimationFrame(rafId)
    if (safetyTimer) clearTimeout(safetyTimer)
    canvas.remove()
    if (document.documentElement.dataset.updateWave === `${variant}-${resolvedDirection}`) {
      delete document.documentElement.dataset.updateWave
    }
    if (activeCleanup === cleanup) activeCleanup = null
    resolveWave?.()
  }
  activeCleanup = cleanup

  if (!ctx) {
    cleanup()
    return done
  }

  document.body.appendChild(canvas)

  // Distance to the farthest corner plus extra margin so the ring completely exits the viewport.
  const farthestCorner = Math.hypot(
    Math.max(originX, width - originX),
    Math.max(originY, height - originY),
  )
  const maxRadius = farthestCorner + 180
  const peakBoost = dark ? 1.0 : 0.85

  const start = performance.now()
  const tick = (now) => {
    if (finished) return
    const elapsed = now - start
    const progress = Math.min(1, elapsed / duration)
    const eased = progress * 0.35 + easeInOutCubic(progress) * 0.65
    const travel = isInward ? 1 - eased : eased
    const radius = travel * maxRadius

    // Smooth fade-in and fade-out envelope.
    const fadeIn = Math.min(1, progress / 0.12)
    const fadeOut = progress > 0.78 ? Math.max(0, 1 - (progress - 0.78) / 0.22) : 1
    const envelope = fadeIn * fadeOut * peakBoost

    const halfBand = 64 + Math.sin(progress * Math.PI) * 96
    const dispersion = 16 + Math.sin(progress * Math.PI) * 26

    ctx.clearRect(0, 0, width, height)
    ctx.globalCompositeOperation = dark ? 'screen' : 'source-over'

    // Chromatic dispersion: 3 overlapping spectral bands sweeping across the entire viewport.
    drawSoftRing(
      ctx,
      width,
      height,
      originX,
      originY,
      radius + dispersion,
      halfBand * 0.72,
      [
        [0.32, 'rgba(255, 110, 64, 0.34)'],
        [0.54, 'rgba(255, 206, 84, 0.44)'],
        [0.76, 'rgba(255, 110, 64, 0.14)'],
      ],
      envelope,
    )

    drawSoftRing(
      ctx,
      width,
      height,
      originX,
      originY,
      radius,
      halfBand * 0.8,
      [
        [0.28, 'rgba(42, 224, 208, 0.24)'],
        [0.5, 'rgba(56, 200, 255, 0.48)'],
        [0.74, 'rgba(42, 224, 208, 0.18)'],
      ],
      envelope,
    )

    drawSoftRing(
      ctx,
      width,
      height,
      originX,
      originY,
      radius - dispersion,
      halfBand * 0.78,
      [
        [0.3, 'rgba(168, 102, 255, 0.36)'],
        [0.54, 'rgba(232, 96, 220, 0.42)'],
        [0.78, 'rgba(130, 110, 255, 0.14)'],
      ],
      envelope,
    )

    // Crisp luminous crest highlight.
    drawSoftRing(
      ctx,
      width,
      height,
      originX,
      originY,
      radius + dispersion * 0.15,
      Math.max(18, halfBand * 0.24),
      [
        [0.45, 'rgba(255, 255, 255, 0.45)'],
        [0.55, 'rgba(255, 255, 255, 0.32)'],
      ],
      envelope * 0.75,
    )

    // Subtle secondary trailing echo wave.
    const p2 = Math.max(0, Math.min(1, (progress - 0.18) / 0.82))
    if (p2 > 0 && p2 < 1) {
      const e2 = p2 * 0.35 + easeInOutCubic(p2) * 0.65
      const r2 = (isInward ? 1 - e2 : e2) * maxRadius * 0.92
      const env2 = Math.sin(p2 * Math.PI) * 0.42 * peakBoost
      drawSoftRing(
        ctx,
        width,
        height,
        originX,
        originY,
        r2,
        42 + Math.sin(p2 * Math.PI) * 54,
        [
          [0.35, 'rgba(196, 110, 255, 0.36)'],
          [0.55, 'rgba(56, 224, 212, 0.38)'],
          [0.75, 'rgba(255, 168, 86, 0.28)'],
        ],
        env2,
      )
    }

    if (progress < 1) {
      rafId = requestAnimationFrame(tick)
    } else {
      cleanup()
    }
  }

  rafId = requestAnimationFrame(tick)
  safetyTimer = setTimeout(cleanup, duration + 250)

  return done
}

/** Convenience helper that resolves the origin from a DOM element. */
export function triggerUpdateWaveFromElement(element, options = {}) {
  const rect = element?.getBoundingClientRect?.()
  const x = rect ? rect.left + rect.width / 2 : undefined
  const y = rect ? rect.top + rect.height / 2 : undefined
  return triggerUpdateWave({ x, y, ...options })
}

/** Convenience helper that resolves the origin from a click/tap event or element. */
export function triggerUpdateWaveFromEvent(event, variant = 'download', direction) {
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  const x = rect ? rect.left + rect.width / 2 : event?.clientX
  const y = rect ? rect.top + rect.height / 2 : event?.clientY
  return triggerUpdateWave({ x, y, variant, direction })
}
