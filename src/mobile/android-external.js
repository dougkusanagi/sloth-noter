import { EXTERNAL_READ, EXTERNAL_RELEASE, EXTERNAL_WRITE } from '../external-notes.js'
import { t } from '../i18n.js'

const ANDROID_FILE = /^content:\/\//

// Error codes from ExternalFiles.kt, in the interface language.
const MESSAGES = {
  changed: 'external.androidChanged',
  permission: 'external.androidPermission',
  'not-opened': 'external.androidPermission',
  missing: 'external.androidMissing',
  'too-large': 'external.androidTooLarge',
  encoding: 'external.androidEncoding',
}

function answer(raw) {
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsed = null
  }
  if (parsed?.ok) return parsed.text ?? null
  throw new Error(t(MESSAGES[parsed?.error] ?? 'error.readFile'))
}

/**
 * On Android a file opened in place ("Open with") is a content:// address that only the
 * native side can read or write. Routes the external-file commands for those addresses to
 * the Android bridge, with the same rules as the desktop (ADR 0055); other calls go to Tauri.
 */
export function androidExternalInvoke(invoke, target = globalThis) {
  return (command, args) => {
    const bridge = target?.SlothSystem
    const path = args?.path
    if (typeof path !== 'string' || !ANDROID_FILE.test(path) || !bridge?.externalRead)
      return invoke(command, args)
    try {
      if (command === EXTERNAL_READ) return Promise.resolve(answer(bridge.externalRead(path)))
      if (command === EXTERNAL_WRITE)
        return Promise.resolve(
          answer(bridge.externalWrite(path, args.contents ?? '', args.expected ?? '')),
        ).then(() => undefined)
      if (command === EXTERNAL_RELEASE)
        return Promise.resolve(answer(bridge.externalRelease(path))).then(() => undefined)
    } catch (error) {
      return Promise.reject(error)
    }
    return invoke(command, args)
  }
}
