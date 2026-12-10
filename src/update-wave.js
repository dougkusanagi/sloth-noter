/**
 * Full-screen prismatic light-refraction wave triggered when starting an app
 * download or update installation. Uses a lightweight WebGL fragment shader
 * paired with a radial backdrop-filter refraction ring, falling back cleanly
 * to CSS when WebGL is unavailable and skipping motion under reduced-motion.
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
  uniform float u_mode; // 0.0 = download, 1.0 = install
  uniform float u_dark; // 0.0 = light theme, 1.0 = dark theme

  float easeOutExpo(float x) {
    return x >= 1.0 ? 1.0 : 1.0 - pow(2.0, -7.2 * x);
  }

  float ring(float dist, float radius, float width) {
    float d = abs(dist - radius);
    return exp(-(d * d) / max(0.00008, width * width));
  }

  void main() {
    vec2 fragPx = vec2(v_uv.x * u_resolution.x, (1.0 - v_uv.y) * u_resolution.y);
    float maxDim = max(u_resolution.x, u_resolution.y);
    float normDist = length(fragPx - u_origin) / maxDim;
    float angle = atan(fragPx.y - u_origin.y, fragPx.x - u_origin.x);

    float t = clamp(u_time / u_duration, 0.0, 1.0);
    float eased = easeOutExpo(t);
    float maxRadius = 1.42;

    // Subtle organic caustic warp along the wave crest.
    float caustic =
      sin(angle * 4.0 + t * 5.0) * 0.009 +
      cos(angle * 7.0 - t * 3.6) * 0.005;

    // Primary wave with chromatic dispersion (R, G, B slightly offset in radius).
    float r1 = eased * maxRadius + caustic;
    float w1 = mix(0.032, 0.095, t);
    float spread = mix(0.014, 0.032, t) * (1.0 + u_mode * 0.25);

    float cr = ring(normDist, r1 + spread, w1);
    float cg = ring(normDist, r1, w1 * 0.92);
    float cb = ring(normDist, r1 - spread, w1);

    // Secondary softer echo wave trailing behind.
    float t2 = clamp((t - 0.14) / 0.86, 0.0, 1.0);
    float r2 = easeOutExpo(t2) * (maxRadius * 0.92) - caustic * 0.6;
    float w2 = mix(0.022, 0.068, t2);
    float echoMask = step(0.14, t) * (1.0 - t2);
    float echo = ring(normDist, r2, w2) * echoMask * 0.55;

    // Prismatic refraction palette harmonizing with Sloth Note terracotta + spectrum.
    vec3 warmCoral = vec3(1.00, 0.44, 0.24);
    vec3 solarGold = vec3(1.00, 0.80, 0.36);
    vec3 prismCyan = vec3(0.20, 0.88, 1.00);
    vec3 prismViolet = vec3(0.68, 0.48, 1.00);

    float hueWave = 0.5 + 0.5 * sin(angle * 2.0 + t * 6.2831);
    vec3 colR = mix(warmCoral, solarGold, hueWave * 0.55);
    vec3 colG = mix(solarGold, prismCyan, 0.45 + 0.35 * u_mode);
    vec3 colB = mix(prismCyan, prismViolet, 0.55);

    vec3 primaryColor = colR * cr + colG * cg * 0.85 + colB * cb * 0.9;
    vec3 echoColor = mix(warmCoral, prismViolet, 0.45 + 0.35 * sin(angle * 3.0 - t * 4.0)) * echo;

    // Crisp specular highlight riding the crest.
    float specular = ring(normDist, r1 + spread * 0.25, w1 * 0.26) * (1.0 - t * 0.7) * 0.55;

    // Brief origin bloom right at the clicked button.
    float originFade = pow(1.0 - min(t * 3.2, 1.0), 2.0);
    float originGlow = exp(-(normDist * normDist) / 0.008) * originFade * 0.8;

    // Soft edge sheen as the wave reaches the viewport perimeter.
    vec2 edgeDist = min(v_uv, 1.0 - v_uv);
    float border = 1.0 - smoothstep(0.0, 0.055, min(edgeDist.x, edgeDist.y));
    float edgePulse = border * sin(clamp((t - 0.18) * 1.45, 0.0, 1.0) * 3.14159) * 0.32;
    vec3 edgeColor = mix(warmCoral, prismCyan, 0.5 + 0.5 * sin(angle + t * 3.0)) * edgePulse;

    float envelope = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.62, 1.0, t));
    vec3 color = (primaryColor + echoColor + vec3(1.0, 0.97, 0.92) * specular + colR * originGlow) * envelope + edgeColor;

    float intensity = mix(0.68, 0.86, u_dark) * (1.0 + u_mode * 0.14);
    float alpha = clamp(max(max(color.r, color.g), color.b) * intensity, 0.0, 0.78);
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
 * Triggers a full-screen prismatic wave expanding from (x, y) viewport coordinates.
 * Non-blocking (pointer-events: none) and self-cleaning on completion.
 * Returns a Promise that resolves once the wave finishes (or immediately if skipped).
 */
export function triggerUpdateWave({ x, y, variant = 'download' } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve()
  if (prefersReducedMotion()) return Promise.resolve()

  activeCleanup?.()

  const width = window.innerWidth || 1280
  const height = window.innerHeight || 800
  const originX = typeof x === 'number' && Number.isFinite(x) ? x : width - 80
  const originY = typeof y === 'number' && Number.isFinite(y) ? y : 24
  const duration = variant === 'install' ? 1480 : 1320
  const dark = isDarkTheme()

  document.documentElement.dataset.updateWave = variant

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
    if (document.documentElement.dataset.updateWave === variant) {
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
    const uDark = gl.getUniformLocation(program, 'u_dark')

    gl.uniform2f(uRes, canvas.width, canvas.height)
    gl.uniform2f(uOrigin, originX * dpr, originY * dpr)
    gl.uniform1f(uDuration, duration / 1000)
    gl.uniform1f(uMode, variant === 'install' ? 1 : 0)
    gl.uniform1f(uDark, dark ? 1 : 0)

    const start = performance.now()
    const tick = (now) => {
      if (finished) return
      const elapsed = now - start
      const progress = Math.min(1, elapsed / duration)
      const eased = progress >= 1 ? 1 : 1 - Math.pow(2, -7.2 * progress)
      const radiusPx = eased * maxRadiusPx * 1.12
      const bandPx = 38 + progress * 92
      const refractAlpha = Math.sin(progress * Math.PI) * 0.9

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
    safetyTimer = setTimeout(cleanup, duration + 250)
  } else {
    // Pure CSS fallback when WebGL is unavailable in the WebView.
    fallbackEl = document.createElement('div')
    fallbackEl.className = `update-wave-fallback update-wave-${variant}`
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

/** Convenience helper that resolves the origin from a click/tap event or element. */
export function triggerUpdateWaveFromEvent(event, variant = 'download') {
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  const x = rect ? rect.left + rect.width / 2 : event?.clientX
  const y = rect ? rect.top + rect.height / 2 : event?.clientY
  return triggerUpdateWave({ x, y, variant })
}
