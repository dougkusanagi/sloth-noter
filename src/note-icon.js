import { frontmatterLineCount } from './frontmatter.js'
import { inlineSyntax } from './live-markdown.js'

// The icon is the emoji (or inline image) at the start of the H1 title (`# 🌱 Título` or
// `# ![alt](src) Título`), so other Markdown apps show it too.
const PART = '\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?'
const EMOJI = `(?:\\p{Regional_Indicator}{2}|[#*0-9]\\uFE0F?\\u20E3|${PART}(?:\\u200D${PART})*)`
const ICON = new RegExp(`^(#[ \\t]+)(${EMOJI})(?:[ \\t]+|$)`, 'u')

function titleIndex(lines) {
  const start = frontmatterLineCount(lines)
  for (let index = start; index < lines.length; index++) {
    if (/^#[ \t]/.test(lines[index]) || lines[index] === '#') return index
    if (lines[index].trim()) return -1
  }
  return -1
}

function leadingTitleImage(rest) {
  const trimmed = rest.trimStart()
  if (!trimmed.startsWith('![')) return null
  const first = inlineSyntax(trimmed)[0]
  if (first?.kind !== 'image' || first.start !== 0) return null
  const offset = rest.length - trimmed.length
  return {
    src: first.src,
    alt: first.alt,
    title: first.title,
    end: offset + first.end,
  }
}

function formatIconImage(asset) {
  const alt = (asset.name ?? '').replace(/[[\]\\\r\n]/g, '')
  const src = asset.src.trim()
  return `![${alt}](${src.includes(' ') ? `<${src}>` : src})`
}

/** The emoji at the start of the note's title, or null. */
export function noteIcon(body) {
  const lines = body.split('\n')
  const index = titleIndex(lines)
  return index < 0 ? null : (lines[index].match(ICON)?.[2] ?? null)
}

/** The inline image at the start of the note's H1 title (`# ![alt](src) Title`), or null. */
export function noteTitleImage(body) {
  if (!body || !body.includes('![')) return null
  const lines = body.split('\n')
  const index = titleIndex(lines)
  if (index < 0) return null
  const rest = lines[index].replace(/^#[ \t]*/, '').replace(/\r$/, '')
  const image = leadingTitleImage(rest)
  return image ? { src: image.src, alt: image.alt, title: image.title } : null
}

/** Sets (or, with no icon, removes) the emoji or image icon at the start of the title. */
export function setNoteIcon(body, icon) {
  const lines = body.split('\n')
  const index = titleIndex(lines)
  if (index < 0) return body
  const line = lines[index]
  const carriage = line.endsWith('\r') ? '\r' : ''
  const cleanLine = line.replace(/\r$/, '')
  let rest = cleanLine.replace(ICON, '$1').replace(/^#[ \t]*/, '')
  const image = leadingTitleImage(rest)
  if (image) rest = rest.slice(image.end).replace(/^[ \t]+/, '')
  const title = rest
  const prefix =
    typeof icon === 'string' && icon
      ? icon
      : icon && typeof icon === 'object' && icon.src
        ? formatIconImage(icon)
        : ''
  lines[index] = prefix
    ? `# ${prefix}${title ? ` ${title}` : ' '}${carriage}`
    : `# ${title}${carriage}`
  return lines.join('\n')
}
