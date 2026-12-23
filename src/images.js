import { titleEnd, titleStart } from './frontmatter.js'
import { noteCover, setNoteCover } from './note-cover.js'
import { noteTitleImage, setNoteIcon } from './note-icon.js'
import { desktopInvoke } from './persistence-desktop.js'
import {
  noteReferences,
  replaceImageSource,
  normalizeImageSource,
  imageReferences,
  markdownTree,
  walk,
} from './markdown-model.js'
import { t } from './i18n.js'
import { WELCOME_IMAGE } from './welcome.js'

const welcomeIllustration = new URL('./assets/welcome-sloth.png', import.meta.url).href
const legacyWelcomeImage =
  'https://raw.githubusercontent.com/dougkusanagi/sloth-noter/main/motion/assets/sloth-hero.png'

export const IMAGE_TYPES = /\.(png|jpe?g|gif|webp|avif|bmp)$/i
export const IMAGE_DATA = /^data:image\/(png|jpeg|gif|webp|avif|bmp);base64,[A-Za-z0-9+/=]+$/i
const cache = new Map()
let generation = 0
let cacheSize = 0
const weights = new Map()
export function clearImageCache() {
  generation++
  cache.clear()
  weights.clear()
  cacheSize = 0
}
// Decrypted images of the shared spaces, kept only in memory: asset path → data URL.
const sharedImages = new Map()
export const hasSharedImage = (src) => sharedImages.has(normalizeImageSource(src))
export const addSharedImage = (src, url) => sharedImages.set(normalizeImageSource(src), url)
export const clearSharedImages = () => sharedImages.clear()
const mime = (name) =>
  ({ jpg: 'jpeg' })[name.split('.').at(-1).toLowerCase()] ?? name.split('.').at(-1).toLowerCase()
export function bytesDataUrl(bytes, name) {
  const chunks = []
  for (let at = 0; at < bytes.length; at += 8192)
    chunks.push(String.fromCharCode(...bytes.slice(at, at + 8192)))
  return `data:image/${mime(name)};base64,${btoa(chunks.join(''))}`
}
export function dataUrlBytes(src) {
  if (!IMAGE_DATA.test(src)) throw new Error(t('images.invalid'))
  const binary = atob(src.slice(src.indexOf(',') + 1))
  if (binary.length > 20 * 1024 * 1024) throw new Error(t('images.invalid'))
  return Array.from(binary, (character) => character.charCodeAt(0))
}
export const isChangelogImage = (src) =>
  /^\/changelog\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|svg)$/i.test(src) && !src.includes('..')

export async function resolveImage(src) {
  src = normalizeImageSource(src)
  if (!src) return null
  if (src === WELCOME_IMAGE || src === legacyWelcomeImage) return welcomeIllustration
  // Bundled release-note illustrations are app resources, not files in the user's vault.
  if (isChangelogImage(src)) return src
  if (/^https?:\/\//i.test(src) || IMAGE_DATA.test(src)) return src
  const shared = sharedImages.get(src)
  // The folder on this device comes first, so a space never replaces a personal image.
  if (shared) return (await localImage(src).catch(() => null)) ?? shared
  return localImage(src)
}
async function localImage(src) {
  if (cache.has(src)) return cache.get(src)
  const version = generation
  const pending = (async () => {
    const invoke = await desktopInvoke()
    if (!invoke) return null
    const bytes = await invoke('image_read', { name: decodeURIComponent(src.replace(/^\.\//, '')) })
    const result = bytesDataUrl(bytes, src)
    if (version !== generation) return result
    weights.set(src, result.length)
    cacheSize += result.length
    while (cacheSize > 40 * 1024 * 1024 && cache.size > 1) {
      const key = cache.keys().next().value
      cacheSize -= weights.get(key) ?? 0
      weights.delete(key)
      cache.delete(key)
    }
    return result
  })()
  cache.set(src, pending)
  pending.catch(() => {
    if (cache.get(src) === pending) cache.delete(src)
  })
  return pending
}
export async function importImage(file, invoke) {
  if (file.nativePath) {
    if (!invoke) throw new Error(t('images.invalid'))
    return invoke('image_import_drop', { path: file.nativePath })
  }
  if (!IMAGE_TYPES.test(file.name) || file.size > 20 * 1024 * 1024)
    throw new Error(t('images.invalid'))
  const bytes = new Uint8Array(await file.arrayBuffer())
  const head = Array.from(bytes.slice(0, 16))
  const ascii = String.fromCharCode(...head)
  const valid =
    ascii.startsWith('\x89PNG\r\n\x1a\n') ||
    ascii.startsWith('GIF87a') ||
    ascii.startsWith('GIF89a') ||
    (head[0] === 255 && head[1] === 216 && head[2] === 255) ||
    (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') ||
    ascii.startsWith('BM') ||
    (ascii.slice(4, 8) === 'ftyp' && /avif|avis/.test(ascii.slice(8)))
  if (!valid) throw new Error(t('images.invalid'))
  if (invoke) {
    const readable = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100)
    const name = `assets/${crypto.randomUUID()}-${readable}`
    await invoke('image_write', { name, bytes: Array.from(bytes) })
    return name
  }
  return bytesDataUrl(bytes, file.name)
}
export function allNotes(document) {
  return [...document.notes, ...document.trash.map((entry) => entry.note)]
}
export function noteImages(notes) {
  const found = new Map()
  for (const note of notes)
    for (const reference of noteReferences(note).images) {
      const image = { ...reference, src: normalizeImageSource(reference.src) }
      const existing = found.get(image.src)
      if (existing) {
        if (!existing.noteIds.includes(note.id)) existing.noteIds.push(note.id)
      } else
        found.set(image.src, { name: image.name || note.name, src: image.src, noteIds: [note.id] })
    }
  return [...found.values()]
}
export function libraryImages(document, diskImages = []) {
  const found = new Map(noteImages(allNotes(document)).map((image) => [image.src, image]))
  for (const asset of [...diskImages, ...(document.assets ?? [])]) {
    const src = normalizeImageSource(asset.src)
    const previous = found.get(src)
    found.set(src, { ...asset, src, noteIds: previous?.noteIds ?? [] })
  }
  return [...found.values()]
}
export function replaceDocumentImage(document, source, target) {
  const replace = (note) => {
    const body = replaceImageSource(note.body, source, target)
    return body === note.body ? note : { ...note, body, revision: note.revision + 1 }
  }
  return {
    ...document,
    notes: document.notes.map(replace),
    trash: document.trash.map((entry) => ({ ...entry, note: replace(entry.note) })),
    assets: (document.assets ?? []).map((image) =>
      image.src === source ? { ...image, src: target } : image,
    ),
  }
}
export function removeDocumentImage(document, source) {
  const remove = (note) => {
    let body = note.body
    const cover = noteCover(body)
    if (cover && normalizeImageSource(cover.url) === normalizeImageSource(source))
      body = setNoteCover(body, null)
    const titleImage = noteTitleImage(body)
    if (titleImage && normalizeImageSource(titleImage.src) === normalizeImageSource(source))
      body = setNoteIcon(body, null)
    const references = imageReferences(body).filter(
      (entry) => normalizeImageSource(entry.src) === normalizeImageSource(source),
    )
    const changes = new Map()
    for (const entry of references) {
      const node = entry.occurrence ?? entry.node
      const from = node.position.start.offset
      changes.set(from, { from, to: node.position.end.offset, text: entry.name })
    }
    const linkedDefinitions = new Set()
    walk(markdownTree(body), (node) => {
      if (node.type === 'linkReference') linkedDefinitions.add(node.identifier)
    })
    for (const entry of references) {
      if (!entry.occurrence || linkedDefinitions.has(entry.node.identifier)) continue
      const from = entry.node.position.start.offset
      changes.set(from, { from, to: entry.node.position.end.offset, text: '' })
    }
    for (const change of [...changes.values()].sort((a, b) => b.from - a.from))
      body = body.slice(0, change.from) + change.text + body.slice(change.to)
    return body === note.body ? note : { ...note, body, revision: note.revision + 1 }
  }
  return {
    ...document,
    notes: document.notes.map(remove),
    trash: document.trash.map((entry) => ({ ...entry, note: remove(entry.note) })),
  }
}
export function markdownImage(name, src) {
  return `![${name.replace(/[[\]\\]/g, '')}](${src.includes(' ') ? '<' + src + '>' : src})`
}

/**
 * Formats an image insertion: inline when the current line already has text
 * (e.g. a task or paragraph), or as a standalone block on an empty line.
 */
export function formatImageInsertion(body, from, to, markdown) {
  if (from === titleEnd(body) && /^#(?: |$)/.test(body.slice(titleStart(body), from)))
    return `\n${markdown}\n`
  const lineStart = body.lastIndexOf('\n', Math.max(0, from - 1)) + 1
  const nextBreak = body.indexOf('\n', to)
  const lineEnd = nextBreak === -1 ? body.length : nextBreak
  const before = body.slice(lineStart, from)
  const after = body.slice(to, lineEnd)
  if (before.trim() || after.trim()) {
    const lead = before && !/\s$/.test(before) ? ' ' : ''
    const trail = after && !/^\s/.test(after) ? ' ' : ''
    return `${lead}${markdown}${trail}`
  }
  return `${from && body[from - 1] !== '\n' ? '\n' : ''}${markdown}\n`
}
