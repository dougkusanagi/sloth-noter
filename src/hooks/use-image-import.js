import { useState } from 'react'
import { importImage, markdownImage } from '../images.js'

/**
 * Shared image import runner used by both desktop and mobile shells.
 * Imports each file, registers the asset in the document, and optionally inserts
 * the resulting Markdown image reference into the target note.
 */
export async function importImageFiles({
  files,
  point,
  noteId,
  current,
  commit,
  invoke,
  insertMarkdown,
  importFile = importImage,
  hasNote = (id) => current.current.notes?.some((entry) => entry.id === id),
  onStart,
  onComplete,
  onError,
}) {
  onStart?.()
  try {
    let nextPoint = point
    for (const file of files) {
      const src = await importFile(file, invoke)
      commit({
        ...current.current,
        assets: [...(current.current.assets ?? []), { name: file.name, src }],
      })
      if (noteId && insertMarkdown) {
        nextPoint = insertMarkdown(markdownImage(file.name, src), nextPoint, noteId)
        if (!hasNote(noteId)) break
      }
    }
    onComplete?.()
    return true
  } catch (cause) {
    onError?.(cause)
    return false
  }
}

/**
 * Shared headless hook for importing image files into the workspace and active note.
 */
export function useImageImport({
  blocked = false,
  switching = false,
  current,
  commit,
  invoke,
  insertMarkdown,
  hasNote,
  onStart,
  onComplete,
  onError,
}) {
  const [imageBusy, setImageBusy] = useState(false)

  async function importImages(files, point, noteId) {
    if (imageBusy || blocked || switching) return false
    setImageBusy(true)
    try {
      return await importImageFiles({
        files,
        point,
        noteId,
        current,
        commit,
        invoke,
        insertMarkdown,
        hasNote,
        onStart,
        onComplete,
        onError,
      })
    } finally {
      setImageBusy(false)
    }
  }

  return { imageBusy, setImageBusy, importImages }
}
