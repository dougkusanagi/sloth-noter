import { toast } from 'sonner'
import { desktopInvoke, tauriBridge } from './persistence-desktop.js'
import { t } from './i18n.js'

const ENABLED_KEY = 'sloth-note:reminders-off'
const STATE_KEY = 'sloth-note:reminders-state'
const ASKED_KEY = 'sloth-note:reminders-asked'
const EXPLAINED_KEY = 'sloth-note:reminders-explained'

/** Android has its own alarms, which work with the app closed. */
export const nativeAlarms = () => typeof window.SlothSystem?.syncReminders === 'function'

/** Whether the system shows the reminders with the app closed. */
export const systemSchedules = () =>
  nativeAlarms() || (Boolean(tauriBridge()) && /Windows/.test(navigator.userAgent))

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

// Each device decides whether it notifies, so the choice stays out of the synced preferences.
export const remindersEnabled = () => read(ENABLED_KEY) !== true
export function setRemindersEnabled(enabled) {
  if (enabled) localStorage.removeItem(ENABLED_KEY)
  else localStorage.setItem(ENABLED_KEY, 'true')
  window.dispatchEvent(new Event('sloth-reminders'))
}

export const readReminderState = () => read(STATE_KEY) ?? {}
export const writeReminderState = (state) => localStorage.setItem(STATE_KEY, JSON.stringify(state))

/** `granted`, `denied`, or `ask` while the person has not answered. */
export function notificationState() {
  if (nativeAlarms()) return window.SlothSystem.notificationState()
  if (tauriBridge()) return 'granted'
  if (typeof Notification === 'undefined') return 'denied'
  return Notification.permission === 'default' ? 'ask' : Notification.permission
}

export async function requestNotifications() {
  if (notificationState() === 'granted') return 'granted'
  if (nativeAlarms())
    return new Promise((resolve) => {
      window.__slothNotifications = (state) => {
        delete window.__slothNotifications
        window.dispatchEvent(new Event('sloth-reminders'))
        resolve(state)
      }
      window.SlothSystem.requestNotifications()
    })
  if (typeof Notification === 'undefined') return 'denied'
  await Notification.requestPermission()
  return notificationState()
}

/** For reminders that were typed or came from another device: asks for the permission once. */
export async function askOnce() {
  if (notificationState() === 'granted' || read(ASKED_KEY)) return
  localStorage.setItem(ASKED_KEY, 'true')
  await requestNotifications()
}

/** After a reminder is set: asks for the permission and says when it would not be shown. */
export async function allowReminders() {
  localStorage.setItem(ASKED_KEY, 'true')
  if (!remindersEnabled()) return toast(t('reminder.off'), { id: 'reminders' })
  if ((await requestNotifications()) !== 'granted')
    return toast.error(t('reminder.blocked'), {
      id: 'reminders',
      duration: 12000,
      action: nativeAlarms() && {
        label: t('reminder.unblock'),
        onClick: () => window.SlothSystem.openNotificationSettings(),
      },
    })
  if (tauriBridge() && !systemSchedules()) {
    if (read(EXPLAINED_KEY)) return
    localStorage.setItem(EXPLAINED_KEY, 'true')
    toast(t('reminder.desktopNote'), { id: 'reminders', duration: 10000 })
  }
}

const payload = (reminder) => ({
  key: reminder.key,
  title: reminder.title || t('reminder.title'),
  body: reminder.noteTitle,
  at: reminder.at,
})

/** Shows a system notification; the message inside the app does not depend on it. */
export async function notifySystem(reminder, onOpen) {
  try {
    const invoke = await desktopInvoke()
    if (invoke) return await invoke('reminder_notify', { reminder: payload(reminder) })
    if (notificationState() !== 'granted') return
    const { title, body, key } = payload(reminder)
    const notification = new Notification(title, { body, tag: key })
    notification.onclick = () => {
      window.focus()
      onOpen(reminder.key)
      notification.close()
    }
  } catch (cause) {
    console.warn('Reminder notification failed', cause)
  }
}

/** Hands the coming reminders to the system, which shows them when the app is closed. */
export async function scheduleReminders(reminders) {
  if (nativeAlarms())
    return window.SlothSystem.syncReminders(
      JSON.stringify(
        reminders.map((reminder) => ({
          ...payload(reminder),
          noteId: reminder.noteId,
          line: reminder.line,
          text: reminder.text,
        })),
      ),
    )
  try {
    const invoke = await desktopInvoke()
    await invoke?.('reminder_schedule', { reminders: reminders.map(payload) })
  } catch (cause) {
    console.warn('Reminders could not be scheduled', cause)
  }
}
