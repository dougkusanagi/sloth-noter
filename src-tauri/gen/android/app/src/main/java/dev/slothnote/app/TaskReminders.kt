package dev.slothnote.app

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Task reminders as notifications (ADR 0065). The page sends every open reminder; this object
 * keeps them and one alarm for the nearest, so they work with the app closed. Restarting the
 * phone, updating the app or changing the clock clears or moves alarms: `TaskReminderReceiver`
 * sets the alarm again.
 */
object TaskReminders {
  const val ACTION_FIRE = "dev.slothnote.app.REMINDER_FIRE"
  const val ACTION_SNOOZE = "dev.slothnote.app.REMINDER_SNOOZE"
  const val ACTION_DONE = "dev.slothnote.app.REMINDER_DONE"
  const val EXTRA_KEY = "dev.slothnote.app.EXTRA_REMINDER_KEY"
  private const val PREFS = "task_reminders"
  private const val CHANNEL = "task-reminders"
  private const val NOTIFICATION_ID = 7
  private const val WINDOW_MS = 7L * 24 * 60 * 60 * 1000
  private const val SNOOZE_MS = 10L * 60 * 1000

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun items(context: Context): List<JSONObject> = try {
    val array = JSONArray(prefs(context).getString("items", "[]"))
    (0 until array.length()).mapNotNull { array.optJSONObject(it) }
  } catch (_: Exception) {
    emptyList()
  }

  private fun times(context: Context, name: String): JSONObject = try {
    JSONObject(prefs(context).getString(name, "{}") ?: "{}")
  } catch (_: Exception) {
    JSONObject()
  }

  private fun saveTime(context: Context, name: String, key: String, time: Long) {
    val limit = System.currentTimeMillis() - 2 * WINDOW_MS
    val kept = JSONObject()
    val current = times(context, name)
    for (entry in current.keys()) if (current.optLong(entry) > limit) kept.put(entry, current.optLong(entry))
    kept.put(key, time)
    prefs(context).edit().putString(name, kept.toString()).commit()
  }

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  fun allowed(context: Context): Boolean =
    (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
        PackageManager.PERMISSION_GRANTED) && manager(context).areNotificationsEnabled()

  fun exact(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
      context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

  @Synchronized
  fun sync(context: Context, json: String?): Boolean {
    val array = try {
      JSONArray(json ?: return false)
    } catch (_: Exception) {
      return false
    }
    prefs(context).edit().putString("items", array.toString()).commit()
    // A task done or a reminder changed in the app takes its notification away.
    val keys = items(context).map { it.optString("key") }.toSet()
    for (shown in manager(context).activeNotifications)
      if (shown.id == NOTIFICATION_ID && shown.tag != null && shown.tag !in keys)
        manager(context).cancel(shown.tag, NOTIFICATION_ID)
    refresh(context)
    return true
  }

  /** Shows what is due and sets the alarm for the next one. */
  @Synchronized
  fun refresh(context: Context) {
    val now = System.currentTimeMillis()
    val seen = times(context, "seen")
    val snoozed = times(context, "snoozed")
    var next = Long.MAX_VALUE
    for (item in items(context)) {
      val key = item.optString("key")
      val at = snoozed.optLong(key, item.optLong("at"))
      if (key.isEmpty() || at <= 0) continue
      if (at > now) next = minOf(next, at)
      else if (at > now - WINDOW_MS && seen.optLong(key) < at && allowed(context)) {
        show(context, item)
        saveTime(context, "seen", key, now)
      }
    }
    val alarms = context.getSystemService(AlarmManager::class.java)
    val alarm = broadcast(context, ACTION_FIRE, "")
    alarms.cancel(alarm)
    if (next == Long.MAX_VALUE) return
    try {
      if (exact(context)) {
        alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm)
        return
      }
    } catch (_: SecurityException) {
      // The permission was taken away in between; the inexact alarm needs none.
    }
    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm)
  }

  fun snooze(context: Context, key: String) {
    saveTime(context, "snoozed", key, System.currentTimeMillis() + SNOOZE_MS)
    manager(context).cancel(key, NOTIFICATION_ID)
    refresh(context)
  }

  /** Queues the change like the widget does: the notes are only written by the page. */
  fun complete(context: Context, key: String) {
    val item = items(context).firstOrNull { it.optString("key") == key } ?: return
    val queued = WidgetTasksStore.enqueueStatus(
      context,
      noteId = item.optString("noteId"),
      line = item.optInt("line"),
      text = item.optString("text"),
      targetStatus = "done",
      exact = true,
    )
    if (!queued) return
    manager(context).cancel(key, NOTIFICATION_ID)
    MainActivity.notifyNativeAction()
  }

  private fun broadcast(context: Context, action: String, key: String): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      key.hashCode(),
      Intent(context, TaskReminderReceiver::class.java).setAction(action).putExtra(EXTRA_KEY, key),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

  private fun show(context: Context, item: JSONObject) {
    val key = item.optString("key")
    manager(context).createNotificationChannel(
      NotificationChannel(
        CHANNEL,
        context.getString(R.string.reminder_channel),
        NotificationManager.IMPORTANCE_HIGH,
      ).apply { lockscreenVisibility = Notification.VISIBILITY_PRIVATE },
    )
    val open = PendingIntent.getActivity(
      context,
      key.hashCode(),
      Intent(context, MainActivity::class.java).apply {
        action = PinnedTasksWidgetProvider.ACTION_OPEN_NOTE
        putExtra(PinnedTasksWidgetProvider.EXTRA_NOTE_ID, item.optString("noteId"))
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      },
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    fun action(label: Int, name: String, locked: Boolean) =
      Notification.Action.Builder(null, context.getString(label), broadcast(context, name, key))
        .apply { if (locked && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setAuthenticationRequired(true) }
        .build()
    val hidden = Notification.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_reminder)
      .setContentTitle(context.getString(R.string.reminder_hidden))
      .build()
    val notification = Notification.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_reminder)
      .setContentTitle(item.optString("title"))
      .setContentText(item.optString("body"))
      .setCategory(Notification.CATEGORY_REMINDER)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setPublicVersion(hidden)
      .setAutoCancel(true)
      .setContentIntent(open)
      .addAction(action(R.string.reminder_done, ACTION_DONE, true))
      .addAction(action(R.string.reminder_snooze, ACTION_SNOOZE, false))
      .build()
    manager(context).notify(key, NOTIFICATION_ID, notification)
  }
}

class TaskReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val key = intent.getStringExtra(TaskReminders.EXTRA_KEY) ?: ""
    when (intent.action) {
      TaskReminders.ACTION_SNOOZE -> TaskReminders.snooze(context, key)
      TaskReminders.ACTION_DONE -> TaskReminders.complete(context, key)
      else -> TaskReminders.refresh(context)
    }
  }
}
