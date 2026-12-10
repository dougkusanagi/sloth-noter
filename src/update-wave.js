/**
 * Full-screen prismatic light-refraction wave triggered when an app update
 * becomes available (converging inward toward the Update button) and when
 * installing an update (expanding outward from the button across the screen).
 * Uses a WebGL fragment shader paired with a radial backdrop-filter refraction
 * ring, falling back cleanly to CSS when WebGL is unavailable and skipping
 * motion under reduced-motion.
 */

const VERTEX_SHADER = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec2 v_uv;
  uniform vec2 u_resolution;
  uniform vec2 u_origin;
  uniform float u_time;
  uniform float u_duration;
  uniform float u_mode; // 0.0 = download/available, 1.0 = install
  uniform float u_direction; // 0.0 = outward (button -> edges), 1.0 = inward (edges -> button)
  uniform float u_dark; // 0.0 = light theme, 1.0 = dark theme

  float easeOutQuart(float x) {
    float inv = 1.0 - x;
    return 1.0 - inv * inv * inv * inv;
  }

  float easeInOutCubic(float x) {
    return x < 0.5
      ? 4.0 * x * x * x
      : 1.0 - pow(-2.0 * x + 2.0, 3.0) * 0.5;
  }

  float ring(float dist, float radius, float width) {
    float d = abs(dist - radius);
    return exp(-(d * d) / max(0.00012, width * width));
  }

  // Vivid 6-band spectral palette (coral -> gold -> emerald -> cyan -> indigo -> magenta).
  vec3 prismPalette(float x) {
    vec3 a = vec3(0.56, 0.52, 0.58);
    vec3 b = vec3(0.46, 0.44, 0.46);
    vec3 c = vec3(1.00, 1.00, 1.00);
    vec3 d = vec3(0.02, 0.30, 0.62);
    return clamp(a + b * cos(6.28318 * (c * x + d)), 0.0, 1.0);
  }

  void main() {
    vec2 fragPx = vec2(v_uv.x * u_resolution.x, (1.0 - v_uv.y) * u_resolution.y);
    float maxDim = max(u_resolution.x, u_resolution.y);
    float normDist = length(fragPx - u_origin) / maxDim;
    float angle = atan(fragPx.y - u_origin.y, fragPx.x - u_origin.x);

    float t = clamp(u_time / u_duration, 0.0, 1.0);
    float travel = mix(easeOutQuart(t), 1.0 - easeInOutCubic(t), u_direction);
    float maxRadius = 1.42;

    // Gentle organic caustic ripple along the wave crest.
    float caustic =
      sin(angle * 4.0 + t * 4.2) * 0.011 +
      cos(angle * 7.0 - t * 3.1) * 0.006;

    // Primary chromatic wave with wide spectral dispersion across R, G, B and violet bands.
    float r1 = travel * maxRadius + caustic;
    float w1 = mix(0.044, 0.112, sin(t * 3.14159));
    float spread = mix(0.022, 0.048, sin(t * 3.14159)) * (1.0 + u_mode * 0.22);

    float b0 = ring(normDist, r1 + spread * 1.35, w1 * 0.96);
    float b1 = ring(normDist, r1 + spread * 0.55, w1 * 0.92);
    float b2 = ring(normDist, r1 - spread * 0.35, w1 * 0.94);
    float b3 = ring(normDist, r1 - spread * 1.25, w1 * 1.02);

    // Secondary colorful echo wave trailing behind the primary crest.
    float t2 = clamp((t - 0.16) / 0.84, 0.0, 1.0);
    float travel2 = mix(easeOutQuart(t2), 1.0 - easeInOutCubic(t2), u_direction);
    float r2 = travel2 * (maxRadius * 0.94) - caustic * 0.7;
    float w2 = mix(0.030, 0.078, sin(t2 * 3.14159));
    float echoMask = step(0.16, t) * (1.0 - t2 * 0.85);
    float echo = ring(normDist, r2, w2) * echoMask * 0.68;

    // Rotating angular spectrum so the wave shimmers richly around the entire ring.
    float hueBase = angle / 6.28318 + t * (0.45 - 0.9 * u_direction);
    vec3 c0 = mix(vec3(1.00, 0.34, 0.22), prismPalette(hueBase + 0.00), 0.75);
    vec3 c1 = mix(vec3(1.00, 0.82, 0.22), prismPalette(hueBase + 0.22), 0.75);
    vec3 c2 = mix(vec3(0.12, 0.92, 0.84), prismPalette(hueBase + 0.50), 0.78);
    vec3 c3 = mix(vec3(0.68, 0.34, 1.00), prismPalette(hueBase + 0.76), 0.80);

    vec3 primaryColor = c0 * b0 + c1 * b1 * 0.95 + c2 * b2 * 0.98 + c3 * b3 * 0.96;
    vec3 echoColor = prismPalette(hueBase + 0.38 - normDist * 0.4) * echo;

    // Crisp iridescent specular highlight riding the crest.
    float specular = ring(normDist, r1 + spread * 0.15, w1 * 0.24) * (0.45 + 0.55 * sin(t * 3.14159)) * 0.52;

    // Origin bloom: brightens the button at launch (outward) or upon arrival (inward).
    float bloomPhase = mix(t, 1.0 - t, u_direction);
    float originFade = pow(1.0 - min(bloomPhase * 2.6, 1.0), 2.0);
    float originGlow = exp(-(normDist * normDist) / 0.011) * originFade * 0.95;
    vec3 originColor = mix(vec3(1.00, 0.55, 0.28), prismPalette(hueBase + 0.15), 0.6);

    // Soft prismatic edge sheen at the viewport perimeter.
    vec2 edgeDist = min(v_uv, 1.0 - v_uv);
    float border = 1.0 - smoothstep(0.0, 0.065, min(edgeDist.x, edgeDist.y));
    float edgeTime = mix(clamp((t - 0.18) * 1.35, 0.0, 1.0), clamp(t * 2.2, 0.0, 1.0), u_direction);
    float edgePulse = border * sin(edgeTime * 3.14159) * 0.42;
    vec3 edgeColor = prismPalette(hueBase + 0.55) * edgePulse;

    float envelope = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.76, 1.0, t));
    vec3 color = (primaryColor + echoColor + vec3(1.0, 0.98, 0.95) * specular + originColor * originGlow) * envelope + edgeColor;

    float intensity = mix(0.84, 0.98, u_dark) * (1.0 + u_mode * 0.10);
    float alpha = clamp(max(max(color.r, color.g), color.b) * intensity, 0.0, 0.90);
    gl_FragColor = vec4(color * alpha, alpha);
  }
`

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

function compileShader(gl, type, source) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  if (!vs || !fs) return null
  const program = gl.createProgram()
  if (!program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  return program
}

/**
 * Triggers a full-screen prismatic wave centered on (x, y) viewport coordinates.
 * - `direction: 'inward'`: converges from viewport edges toward the button (used when an update appears).
 * - `direction: 'outward'`: expands from the button toward viewport edges (used when installing).
 * Non-blocking (pointer-events: none) and self-cleaning on completion.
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
  const duration = variant === 'install' ? 2600 : 2400
  const dark = isDarkTheme()

  document.documentElement.dataset.updateWave = `${variant}-${resolvedDirection}`

  // Layer 1: Optical refraction ring that subtly bends/brightens real DOM pixels underneath.
  const refract = document.createElement('div')
  refract.className = 'update-wave-refract'
  refract.setAttribute('aria-hidden', 'true')
  refract.style.setProperty('--wave-x', `${originX}px`)
  refract.style.setProperty('--wave-y', `${originY}px`)
  document.body.appendChild(refract)

  // Layer 2: WebGL prismatic light shader (with automatic CSS fallback).
  const canvas = document.createElement('canvas')
  canvas.className = 'update-wave-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))

  const gl =
    canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true }) ||
    canvas.getContext('experimental-webgl', { alpha: true, antialias: false })
  const program = gl ? createProgram(gl) : null

  let fallbackEl = null
  let rafId = 0
  let safetyTimer = 0
  let finished = false
  let buffer = null
  let resolveWave = null
  const done = new Promise((resolve) => {
    resolveWave = resolve
  })

  const cleanup = () => {
    if (finished) return
    finished = true
    if (rafId) cancelAnimationFrame(rafId)
    if (safetyTimer) clearTimeout(safetyTimer)
    if (gl && program) {
      if (buffer) gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
    canvas.remove()
    refract.remove()
    fallbackEl?.remove()
    if (document.documentElement.dataset.updateWave === `${variant}-${resolvedDirection}`) {
      delete document.documentElement.dataset.updateWave
    }
    if (activeCleanup === cleanup) activeCleanup = null
    resolveWave?.()
  }
  activeCleanup = cleanup

  const maxRadiusPx = Math.hypot(
    Math.max(originX, width - originX),
    Math.max(originY, height - originY),
  )

  if (gl && program) {
    document.body.appendChild(canvas)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.useProgram(program)

    buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    )
    const posLoc = gl.getAttribLocation(program, 'a_pos')
    gl.enableVertexAttribArray(posLoc)
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

    const uRes = gl.getUniformLocation(program, 'u_resolution')
    const uOrigin = gl.getUniformLocation(program, 'u_origin')
    const uTime = gl.getUniformLocation(program, 'u_time')
    const uDuration = gl.getUniformLocation(program, 'u_duration')
    const uMode = gl.getUniformLocation(program, 'u_mode')
    const uDirection = gl.getUniformLocation(program, 'u_direction')
    const uDark = gl.getUniformLocation(program, 'u_dark')

    gl.uniform2f(uRes, canvas.width, canvas.height)
    gl.uniform2f(uOrigin, originX * dpr, originY * dpr)
    gl.uniform1f(uDuration, duration / 1000)
    gl.uniform1f(uMode, variant === 'install' ? 1 : 0)
    gl.uniform1f(uDirection, isInward ? 1 : 0)
    gl.uniform1f(uDark, dark ? 1 : 0)

    const start = performance.now()
    const tick = (now) => {
      if (finished) return
      const elapsed = now - start
      const progress = Math.min(1, elapsed / duration)
      const easeOut = 1 - Math.pow(1 - progress, 4)
      const easeInOut =
        progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2
      const travel = isInward ? 1 - easeInOut : easeOut
      const radiusPx = travel * maxRadiusPx * 1.12
      const bandPx = 44 + Math.sin(progress * Math.PI) * 105
      const refractAlpha = Math.sin(progress * Math.PI) * 0.92

      refract.style.setProperty('--wave-r', `${radiusPx.toFixed(1)}px`)
      refract.style.setProperty('--wave-band', `${bandPx.toFixed(1)}px`)
      refract.style.opacity = refractAlpha.toFixed(3)

      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(uTime, elapsed / 1000)
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      if (progress < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        cleanup()
      }
    }
    rafId = requestAnimationFrame(tick)
    // Guarantee completion even if rAF is throttled by the OS/WebView.
    safetyTimer = setTimeout(cleanup, duration + 300)
  } else {
    // Pure CSS fallback when WebGL is unavailable in the WebView.
    fallbackEl = document.createElement('div')
    fallbackEl.className = `update-wave-fallback update-wave-${variant} update-wave-${resolvedDirection}`
    fallbackEl.setAttribute('aria-hidden', 'true')
    fallbackEl.style.setProperty('--wave-x', `${originX}px`)
    fallbackEl.style.setProperty('--wave-y', `${originY}px`)
    fallbackEl.style.setProperty('--wave-max', `${Math.round(maxRadiusPx * 1.15)}px`)
    document.body.appendChild(fallbackEl)
    refract.classList.add('is-fallback')
    safetyTimer = setTimeout(cleanup, duration)
  }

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
