import { frontmatterEnd } from './frontmatter.js'
import { t } from './i18n.js'
import { stripTaskDates } from './task-dates.js'

const LEADING = [
  /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX-]\]\s*)?/, // list and task markers
  /^#{1,6}\s+/,
  /^>\s*/,
  /^!?\[\[/,
  /^`+/,
]

function stripLeading(text) {
  for (let again = true; again;) {
    again = false
    for (const pattern of LEADING) {
      const next = text.replace(pattern, '')
      if (next !== text) {
        text = next
        again = true
      }
    }
  }
  return text
}

/**
 * Notes named after their first line can start with Markdown syntax (`- [ ] task`,
 * `![[image]]`, a code fence). The library and tabs show the text without it, and
 * fall back to a placeholder when nothing readable is left. The file name is untouched.
 */
export function displayName(name, keepExtension = false) {
  const extension = /\.md$/i.exec(name)?.[0] ?? ''
  let text = (extension ? name.slice(0, -extension.length) : name).replace(
    /!\[[^\]]*\]\((?:<[^>\n]+>|[^)\n]+)\)/g,
    '',
  )
  text = stripLeading(text)
  text = text.replace(/(?:\]\]|`+)\s*$/, '').trim()
  // The file keeps this name until the note has a title.
  const fresh = /^new note( \(\d+\))?$/.exec(text)
  if (fresh) return `${t('menu.newNote')}${fresh[1] ?? ''}`
  if (!/[\p{L}\p{N}]/u.test(text)) return t('sidebar.untitled')
  return keepExtension ? text + extension : text
}

/** First readable line after the title, without inline Markdown, for the library list. */
export function notePreview(body, limit = 96) {
  const lines = body
    .slice(frontmatterEnd(body))
    // A line with only an image (like the cover) can hold a long data URL: drop it first.
    .replace(/^!\[[^\]\n]*\]\([^\n]*\)[ \t]*$/gm, '')
    .slice(0, 1200)
    .replace(/<!--\s*\/?sloth:(?:table|block|columns?)\b[^>]*-->[ \t]*/g, '')
    .replace(/<span style="(?:(?:color|background-color):#[0-9a-f]{6};?){1,2}">|<\/span>/g, '')
    .split('\n')
  for (const line of lines.slice(/^#\s/.test(lines[0]) ? 1 : 0)) {
    const clean = stripLeading(line)
      // An image cut by the slice (long data URL) has no closing parenthesis.
      .replace(/!\[[^\]]*\]\([^)]*(?:\)|$)|!\[\[[^\]]*\]\]/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => label ?? target)
      .replace(/[*_~`]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    const text = stripTaskDates(clean)
    if (/[\p{L}\p{N}]/u.test(text)) return text.length > limit ? `${text.slice(0, limit)}…` : text
  }
  return ''
}
