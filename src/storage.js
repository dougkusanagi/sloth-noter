import { DEFAULT_LANGUAGE, isLanguage } from './i18n.js'

/** Editor text size in px. 16 keeps a page dense, closer to a plain-text editor. */
export const FONT_SIZE = { min: 12, max: 24, default: 16 }

/** Width of the text column in px (the default is the long-standing 760). */
export const CONTENT_WIDTH = { min: 520, max: 1400, step: 20, default: 760 }
export const contentWidth = (prefs) =>
  Math.min(
    CONTENT_WIDTH.max,
    Math.max(CONTENT_WIDTH.min, Math.round(Number(prefs.contentWidth) || CONTENT_WIDTH.default)),
  )

export const STORAGE_KEY = 'sloth-note:v3'
export const V2_KEY = 'sloth-note:v2'
export const LEGACY_KEY = 'sloth-note:v1'

export function newDocument() {
  return {
    version: 3,
    notes: [
      {
        id: 'welcome',
        name: 'Rascunho.md',
        body: '# Rascunho\n\n',
        revision: 0,
        modifiedAt: Date.now(),
      },
    ],
    trash: [],
    openIds: ['welcome'],
    activeId: 'welcome',
    preferences: {
      tabsVisible: true,
      theme: 'system',
      historyEnabled: false,
      fontSize: FONT_SIZE.default,
      language: DEFAULT_LANGUAGE,
    },
  }
}

function validateNote(note, ids) {
  if (
    !note ||
    typeof note.id !== 'string' ||
    !note.id ||
    ids.has(note.id) ||
    typeof note.name !== 'string' ||
    !note.name ||
    typeof note.body !== 'string' ||
    !Number.isSafeInteger(note.revision) ||
    note.revision < 0
  )
    throw new Error('Invalid saved note')
  if (note.group !== undefined && (typeof note.group !== 'string' || !note.group.trim()))
    throw new Error('Invalid note group')
  if (note.createdAt !== undefined && (!Number.isSafeInteger(note.createdAt) || note.createdAt < 0))
    throw new Error('Invalid note creation date')
  if (
    note.modifiedAt !== undefined &&
    (!Number.isSafeInteger(note.modifiedAt) || note.modifiedAt < 0)
  )
    throw new Error('Invalid note date')
  if (
    note.completedAt !== undefined &&
    (!Number.isSafeInteger(note.completedAt) || note.completedAt < 0)
  )
    throw new Error('Invalid completion date')
  ids.add(note.id)
}

export function validateDocument(value) {
  if (
    !value ||
    value.version !== 3 ||
    !Array.isArray(value.notes) ||
    !Array.isArray(value.trash) ||
    !Array.isArray(value.openIds)
  )
    throw new Error('Invalid saved notes')
  const ids = new Set()
  for (const note of value.notes) validateNote(note, ids)
  if (
    value.groups !== undefined &&
    (!Array.isArray(value.groups) ||
      value.groups.some((group) => typeof group !== 'string' || !group.trim()) ||
      new Set(value.groups).size !== value.groups.length ||
      value.notes.some((note) => note.group && !value.groups.includes(note.group)))
  )
    throw new Error('Invalid note groups')
  for (const entry of value.trash) {
    if (
      !entry ||
      !Number.isSafeInteger(entry.index) ||
      entry.index < 0 ||
      !Number.isSafeInteger(entry.deletedAt) ||
      entry.deletedAt < 0
    )
      throw new Error('Invalid deleted note')
    validateNote(entry.note, ids)
  }
  const activeIds = new Set(value.notes.map((note) => note.id))
  if (
    new Set(value.openIds).size !== value.openIds.length ||
    value.openIds.some((id) => !activeIds.has(id))
  )
    throw new Error('Invalid open tabs')
  if (
    value.pinnedIds !== undefined &&
    (!Array.isArray(value.pinnedIds) ||
      new Set(value.pinnedIds).size !== value.pinnedIds.length ||
      value.pinnedIds.some((id) => !value.openIds.includes(id)))
  )
    throw new Error('Invalid pinned tabs')
  if (
    value.activeId !== null &&
    (!activeIds.has(value.activeId) || !value.openIds.includes(value.activeId))
  )
    throw new Error('Invalid active note')
  if ((value.openIds.length === 0) !== (value.activeId === null))
    throw new Error('Invalid active note')
  if (value.assets !== undefined) {
    if (
      !Array.isArray(value.assets) ||
      new Set(value.assets.map((image) => image.src)).size !== value.assets.length ||
      value.assets.some(
        (image) =>
          !image || typeof image.name !== 'string' || typeof image.src !== 'string' || !image.src,
      )
    )
      throw new Error('Invalid image library')
  }
  const prefs = value.preferences
  if (prefs?.noteSort !== undefined && !['recent', 'alphabetical'].includes(prefs.noteSort))
    throw new Error('Invalid note order')
  if (prefs?.openFirst !== undefined && typeof prefs.openFirst !== 'boolean')
    throw new Error('Invalid open notes order preference')
  if (prefs?.taskDates !== undefined && typeof prefs.taskDates !== 'boolean')
    throw new Error('Invalid task dates preference')
  if (prefs?.moveCompletedTasks !== undefined && typeof prefs.moveCompletedTasks !== 'boolean')
    throw new Error('Invalid move completed tasks preference')
  if (prefs?.wrapLines !== undefined && typeof prefs.wrapLines !== 'boolean')
    throw new Error('Invalid line wrapping preference')
  if (prefs?.boardGrouped !== undefined && typeof prefs.boardGrouped !== 'boolean')
    throw new Error('Invalid board grouping preference')
  if (
    prefs?.boardNotes !== undefined &&
    (!prefs.boardNotes ||
      Array.isArray(prefs.boardNotes) ||
      typeof prefs.boardNotes !== 'object' ||
      Object.values(prefs.boardNotes).some((value) => typeof value !== 'boolean'))
  )
    throw new Error('Invalid board view preferences')
  if (
    prefs?.templateNotes !== undefined &&
    (!prefs.templateNotes ||
      Array.isArray(prefs.templateNotes) ||
      typeof prefs.templateNotes !== 'object' ||
      Object.values(prefs.templateNotes).some((value) => typeof value !== 'boolean'))
  )
    throw new Error('Invalid template note preferences')
  if (
    prefs?.wrapLinesByNote !== undefined &&
    (!prefs.wrapLinesByNote ||
      Array.isArray(prefs.wrapLinesByNote) ||
      typeof prefs.wrapLinesByNote !== 'object' ||
      Object.values(prefs.wrapLinesByNote).some((value) => typeof value !== 'boolean'))
  )
    throw new Error('Invalid note line wrapping preferences')
  if (
    prefs?.shortcuts !== undefined &&
    (!prefs.shortcuts ||
      Array.isArray(prefs.shortcuts) ||
      typeof prefs.shortcuts !== 'object' ||
      Object.values(prefs.shortcuts).some(
        (keys) => typeof keys !== 'string' || !keys || keys.length > 40,
      ))
  )
    throw new Error('Invalid shortcut preferences')
  if (
    !prefs ||
    typeof prefs.tabsVisible !== 'boolean' ||
    !['system', 'light', 'dark'].includes(prefs.theme) ||
    !Number.isInteger(prefs.fontSize) ||
    prefs.fontSize < FONT_SIZE.min ||
    prefs.fontSize > FONT_SIZE.max ||
    (prefs.language !== undefined && !isLanguage(prefs.language))
  )
    throw new Error('Invalid preferences')
  return value
}

function migrateV1(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.notes) || value.notes.length === 0)
    throw new Error('Invalid legacy notes')
  const migrated = {
    version: 3,
    notes: value.notes,
    trash: [],
    openIds: value.notes.map((note) => note.id),
    activeId: value.activeId,
    preferences: {
      tabsVisible: true,
      theme: 'system',
      historyEnabled: false,
      fontSize: FONT_SIZE.default,
      language: DEFAULT_LANGUAGE,
    },
  }
  return validateDocument(migrated)
}

function migrateV2(value) {
  if (!value || value.version !== 2) throw new Error('Invalid legacy notes')
  return validateDocument({ ...value, version: 3, trash: [] })
}

function message(error) {
  return error instanceof Error ? error.message : 'Storage is unavailable'
}

/**
 * Reads a document from raw payloads, without touching any storage API.
 *
 * `current` is the payload of the schema in use and `legacy` describes an older
 * record found by the adapter. The result keeps the caller's raw payload when
 * the data cannot be parsed, so nothing is replaced silently.
 */
export function readStoredDocument({ current, legacy }) {
  let document
  try {
    document =
      current !== null
        ? validateDocument(JSON.parse(current))
        : legacy === null
          ? newDocument()
          : legacy.source === 'v2'
            ? migrateV2(JSON.parse(legacy.raw))
            : migrateV1(JSON.parse(legacy.raw))
  } catch (error) {
    return {
      document: newDocument(),
      error: message(error),
      blocked: true,
      raw: current,
      needsWrite: false,
    }
  }
  return { document, error: null, blocked: false, raw: null, needsWrite: current === null }
}

export function serializeDocument(document) {
  validateDocument(document)
  return JSON.stringify(document)
}

export function loadDocument(storage) {
  let current = null
  let legacy = null
  try {
    current = storage.getItem(STORAGE_KEY)
    if (current === null) {
      const version2 = storage.getItem(V2_KEY)
      if (version2 !== null) legacy = { source: 'v2', raw: version2 }
      else {
        const version1 = storage.getItem(LEGACY_KEY)
        if (version1 !== null) legacy = { source: 'v1', raw: version1 }
      }
    }
  } catch (error) {
    return { document: newDocument(), error: message(error), blocked: true, raw: null }
  }
  const read = readStoredDocument({ current, legacy })
  if (!read.needsWrite)
    return { document: read.document, error: read.error, blocked: read.blocked, raw: read.raw }
  return {
    document: read.document,
    error: saveDocument(storage, read.document),
    blocked: false,
    raw: null,
  }
}

export function saveDocument(storage, document) {
  try {
    storage.setItem(STORAGE_KEY, serializeDocument(document))
    return null
  } catch (error) {
    return message(error)
  }
}
