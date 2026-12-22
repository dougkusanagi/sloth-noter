import { createElement, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { ToastButtons } from '../components/toast-buttons.jsx'
import { tauriBridge } from '../persistence-desktop.js'
import {
  askOnce,
  nativeAlarms,
  notifySystem,
  readReminderState,
  remindersEnabled,
  scheduleReminders,
  writeReminderState,
} from '../reminder-notifications.js'
import { openReminders, pendingReminders, SNOOZE } from '../task-reminders.js'
import { clockTime } from '../task-dates.js'
import { t } from '../i18n.js'

/** Timers stop while the computer sleeps, so the time is checked again at least this often. */
const LONGEST_WAIT = 30 * 1000
const GROUP_FROM = 4

/**
 * Shows the reminders (`⏰`) of the open tasks when they are due. On Android the system does it;
 * elsewhere the open app does, and those missed while it was closed appear at the next start.
 */
export function useTaskReminders({ notes, ready, onOpen, onShowTasks }) {
  const latest = useRef({})
  latest.current = { notes, onOpen, onShowTasks }
  const recheck = useRef(null)

  useEffect(() => {
    if (!ready) return
    let timer = null
    let planned = null
    const shown = new Set()
    const list = () => (remindersEnabled() ? openReminders(latest.current.notes) : [])
    const open = (key) => {
      // The task may have moved since the reminder appeared.
      const reminder = openReminders(latest.current.notes).find((item) => item.key === key)
      if (reminder) latest.current.onOpen(reminder.noteId, reminder.offset)
      toast.dismiss(`reminder-${key}`)
    }
    const snooze = (reminder) => {
      const until = Date.now() + SNOOZE
      const state = readReminderState()
      writeReminderState({ ...state, snoozed: { ...state.snoozed, [reminder.key]: until } })
      toast.dismiss(`reminder-${reminder.key}`)
      toast(t('reminder.snoozed', { time: clockTime(new Date(until)) }), { id: 'reminders' })
      check()
    }
    function show(reminders) {
      if (reminders.length >= GROUP_FROM) {
        toast(t('reminder.missed', { count: reminders.length }), {
          id: 'reminders-missed',
          duration: Infinity,
          action: {
            label: t('reminder.showTasks'),
            onClick: () => latest.current.onShowTasks(),
          },
        })
        return
      }
      for (const reminder of reminders) {
        const id = `reminder-${reminder.key}`
        shown.add(reminder.key)
        toast(reminder.title || t('reminder.title'), {
          id,
          duration: Infinity,
          description: createElement(
            'div',
            { className: 'reminder-toast' },
            createElement('span', null, `${t('reminder.title')} · ${reminder.noteTitle}`),
            createElement(ToastButtons, {
              items: [
                [t('reminder.open'), () => open(reminder.key)],
                [t('reminder.snooze'), () => snooze(reminder)],
              ],
            }),
          ),
        })
        void notifySystem(reminder, open)
      }
    }
    function check() {
      clearTimeout(timer)
      const reminders = list()
      if (nativeAlarms()) {
        if (reminders.some((item) => item.at > Date.now())) void askOnce()
        return plan(reminders)
      }
      const keys = new Set(reminders.map((item) => item.key))
      // A task done, or a reminder changed, no longer needs its message.
      for (const key of shown)
        if (!keys.has(key)) {
          toast.dismiss(`reminder-${key}`)
          shown.delete(key)
        }
      const now = Date.now()
      const { due, next, state } = pendingReminders(reminders, readReminderState(), now)
      if (due.length) {
        writeReminderState(state)
        show(due)
      }
      plan(
        reminders
          .map((item) => ({ ...item, at: state.snoozed[item.key] ?? item.at }))
          .filter((item) => item.at > now)
          .sort((a, b) => a.at - b.at),
      )
      if (next < Infinity) timer = setTimeout(check, Math.min(next - now, LONGEST_WAIT))
    }
    function plan(reminders) {
      const signature = JSON.stringify(
        reminders.map(({ key, at, line, noteTitle }) => [key, at, line, noteTitle]),
      )
      if (signature === planned) return
      planned = signature
      void scheduleReminders(reminders)
    }
    recheck.current = check
    check()
    window.addEventListener('focus', check)
    window.addEventListener('sloth-reminders', check)
    let stop = null
    let active = true
    if (tauriBridge() && !nativeAlarms())
      import('@tauri-apps/api/event')
        .then(({ listen }) => listen('reminder-open', ({ payload }) => open(payload)))
        .then((unlisten) => (active ? (stop = unlisten) : unlisten()))
        .catch(() => {})
    return () => {
      active = false
      stop?.()
      clearTimeout(timer)
      recheck.current = null
      window.removeEventListener('focus', check)
      window.removeEventListener('sloth-reminders', check)
    }
  }, [ready])

  useEffect(() => recheck.current?.(), [notes])
}
