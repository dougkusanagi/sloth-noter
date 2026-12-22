import { SHORTCUT_ACTIONS, keysFor, shortcutAction } from './shortcut-registry.js'

/** `[keys, label]` for every shortcut, with the user's choices; used by the shortcut list. */
export const shortcutList = () =>
  SHORTCUT_ACTIONS.flatMap((action) => keysFor(action.id).map((keys) => [keys, action.label]))

/** The default shortcuts, `[keys, label]`. */
export const SHORTCUTS = shortcutList()

/** The app action for a keydown (`newNote`, `tab3`, `larger`…), or null. */
export const appShortcut = (event) => shortcutAction(event, 'app')?.id ?? null

const WHEEL_STEP = 50

/**
 * Turns Ctrl+scroll into size steps: 1 up, -1 down, 0 while there is too little movement. A mouse
 * notch is one step; a trackpad pinch sends many small deltas, which add up to one.
 */
export function wheelSteps() {
  let total = 0
  return ({ deltaY, deltaMode = 0 }) => {
    if (!deltaY) return 0
    const delta = deltaMode ? Math.sign(deltaY) * WHEEL_STEP : deltaY
    total = Math.sign(total) === Math.sign(delta) ? total + delta : delta
    if (Math.abs(total) < WHEEL_STEP) return 0
    total = 0
    return delta < 0 ? 1 : -1
  }
}
