import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy } from 'lucide-react'

export const CSS_COLOR_RE =
  /(#[0-9a-fA-F]{3,8}\b|rgba?\(\s*[\d.\s%,/]+\)|hsla?\(\s*[\d.\s%,/degturnrad]+\))/gi

export const isCssLanguage = (language) => /^(css|scss|sass|less)$/i.test(String(language ?? ''))

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function parseColorToRgba(input) {
  if (typeof document === 'undefined') return { r: 0, g: 0, b: 0, a: 1 }
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return { r: 0, g: 0, b: 0, a: 1 }
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = input
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  return { r, g, b, a: Math.round((a / 255) * 100) / 100 }
}

function rgbaToHex({ r, g, b }) {
  return (
    '#' +
    [r, g, b]
      .map((channel) => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  )
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16) || 0
  const g = parseInt(clean.slice(2, 4), 16) || 0
  const b = parseInt(clean.slice(4, 6), 16) || 0
  return { r, g, b }
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
  }
  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  }
}

export function CssColorSwatch({ value, onCopy }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [rgba, setRgba] = useState(() => parseColorToRgba(value))
  const popRef = useRef(null)

  useEffect(() => {
    setRgba(parseColorToRgba(value))
  }, [value])

  useEffect(() => {
    if (!open) return
    const onPointer = (event) => {
      if (!popRef.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const hex = rgbaToHex(rgba)
  const hsl = rgbToHsl(rgba)
  const rgbaText =
    rgba.a < 1
      ? `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${rgba.a})`
      : `rgb(${rgba.r}, ${rgba.g}, ${rgba.b})`
  const hslaText =
    rgba.a < 1
      ? `hsla(${hsl.h}, ${hsl.s}%, ${hsl.l}%, ${rgba.a})`
      : `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`

  const formats = [
    ['HEX', hex],
    ['RGB', rgbaText],
    ['HSL', hslaText],
  ]

  function openPicker(event) {
    event.stopPropagation()
    const box = event.currentTarget.getBoundingClientRect()
    setPos({
      x: Math.max(8, Math.min(box.left, window.innerWidth - 260)),
      y: Math.max(8, Math.min(box.bottom + 6, window.innerHeight - 210)),
    })
    setOpen((prev) => !prev)
  }

  return (
    <>
      <button
        type="button"
        className="css-color-swatch"
        style={{ '--swatch-color': rgbaText }}
        title={value}
        aria-label={`Cor ${value}`}
        onClick={openPicker}
      />
      {open &&
        createPortal(
          <div
            ref={popRef}
            className="css-color-popover"
            role="dialog"
            aria-label={`Seletor de cor ${value}`}
            style={{ left: pos.x, top: pos.y }}
          >
            <div className="css-color-popover-top">
              <input
                type="color"
                className="css-color-native"
                value={hex}
                aria-label="Escolher cor"
                onChange={(event) => {
                  const rgb = hexToRgb(event.target.value)
                  setRgba((prev) => ({ ...rgb, a: prev.a }))
                }}
              />
              <label className="css-color-alpha">
                <span>Alpha</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={rgba.a}
                  onChange={(event) =>
                    setRgba((prev) => ({ ...prev, a: Number(event.target.value) }))
                  }
                />
              </label>
            </div>
            <div className="css-color-formats">
              {formats.map(([label, formatted]) => (
                <button
                  key={label}
                  type="button"
                  className="css-color-format-row"
                  onClick={() => {
                    onCopy?.(formatted)
                    if (!onCopy) navigator.clipboard?.writeText(formatted).catch(() => {})
                  }}
                >
                  <span className="css-color-format-label">{label}</span>
                  <code>{formatted}</code>
                  <Copy size={12} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
