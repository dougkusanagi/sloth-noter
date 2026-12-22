import { useEffect, useState } from 'react'
import { Switch } from './controls.jsx'
import {
  nativeAlarms,
  notificationState,
  remindersEnabled,
  requestNotifications,
  setRemindersEnabled,
  systemSchedules,
} from '../reminder-notifications.js'
import { t } from '../i18n.js'

/**
 * Shared editor toggles (wrap lines & task dates) used by both desktop SettingsDialog
 * and the mobile settings screen.
 */
export function EditorToggleSettings({ prefs, onChange, variant = 'desktop' }) {
  const prefix = variant === 'mobile' ? 'mobile' : 'settings'
  const items = [
    {
      id: `${prefix}-wrap-lines`,
      title: t('settings.wrapLines'),
      hint: t('settings.wrapLinesHint'),
      checked: prefs.wrapLines !== false,
      onChange: (wrapLines) => onChange({ wrapLines }),
    },
    {
      id: `${prefix}-task-dates`,
      title: t('settings.taskDates'),
      hint: t('settings.taskDatesHint'),
      checked: prefs.taskDates !== false,
      onChange: (taskDates) => onChange({ taskDates }),
    },
    {
      id: `${prefix}-move-completed-tasks`,
      title: t('settings.moveCompletedTasks'),
      hint: t('settings.moveCompletedTasksHint'),
      checked: prefs.moveCompletedTasks !== false,
      onChange: (moveCompletedTasks) => onChange({ moveCompletedTasks }),
    },
  ]

  if (variant === 'mobile') {
    return (
      <>
        {items.map((item) => (
          <div key={item.id} className="settings-row">
            <label htmlFor={item.id}>
              {item.title}
              <small>{item.hint}</small>
            </label>
            <Switch id={item.id} checked={item.checked} onChange={item.onChange} />
          </div>
        ))}
      </>
    )
  }

  return (
    <>
      {items.map((item) => (
        <div key={item.id} className="setting">
          <div className="setting-text">
            <label htmlFor={item.id}>{item.title}</label>
            {item.hint && <p>{item.hint}</p>}
          </div>
          <div className="setting-control">
            <Switch id={item.id} checked={item.checked} onChange={item.onChange} />
          </div>
        </div>
      ))}
    </>
  )
}

/** Whether this device notifies about reminders, and the permissions that are missing for it. */
export function ReminderSettings({ variant = 'desktop' }) {
  const mobile = variant === 'mobile'
  const [, refresh] = useState(0)
  useEffect(() => {
    // The permissions change in the system settings, outside the app.
    const update = () => refresh((count) => count + 1)
    const events = ['focus', 'sloth-reminders']
    for (const name of events) window.addEventListener(name, update)
    document.addEventListener('visibilitychange', update)
    return () => {
      for (const name of events) window.removeEventListener(name, update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  const enabled = remindersEnabled()
  const id = `${mobile ? 'mobile' : 'settings'}-reminders`
  const blocked = enabled && notificationState() !== 'granted'
  const inexact = enabled && !blocked && nativeAlarms() && !window.SlothSystem.exactReminders()
  const allow = async () => {
    if ((await requestNotifications()) !== 'granted' && nativeAlarms())
      window.SlothSystem.openNotificationSettings()
  }
  const rows = [
    {
      id,
      title: t('settings.reminders'),
      hint: t(systemSchedules() ? 'settings.remindersHintClosed' : 'settings.remindersHintOpen'),
      control: (
        <Switch
          id={id}
          checked={enabled}
          onChange={(value) => {
            setRemindersEnabled(value)
            if (value) void requestNotifications()
          }}
        />
      ),
    },
    blocked && {
      title: t('settings.remindersBlocked'),
      control: (
        <button type="button" className="button small" onClick={allow}>
          {t('settings.remindersAllow')}
        </button>
      ),
    },
    inexact && {
      title: t('settings.remindersExact'),
      hint: t('settings.remindersExactHint'),
      control: (
        <button
          type="button"
          className="button small"
          onClick={() => window.SlothSystem.openExactReminderSettings()}
        >
          {t('settings.remindersExactAllow')}
        </button>
      ),
    },
  ].filter(Boolean)
  return rows.map((row) => {
    const Label = row.id ? 'label' : 'span'
    return mobile ? (
      <div key={row.title} className="settings-row">
        <Label htmlFor={row.id} className={row.id ? undefined : 'settings-row-title'}>
          {row.title}
          {row.hint && <small>{row.hint}</small>}
        </Label>
        {row.control}
      </div>
    ) : (
      <div key={row.title} className="setting">
        <div className="setting-text">
          <Label htmlFor={row.id}>{row.title}</Label>
          {row.hint && <p>{row.hint}</p>}
        </div>
        <div className="setting-control">{row.control}</div>
      </div>
    )
  })
}
