//! Task reminders as system notifications (ADR 0065).
//!
//! The page decides what is due and calls `reminder_notify`. On Windows the next reminders are
//! also handed to the system, which shows them when the app is closed.

use serde::Deserialize;
use tauri::AppHandle;
#[cfg(any(windows, target_os = "linux"))]
use tauri::{Emitter, Manager};

#[derive(Clone, Debug, Deserialize)]
pub struct Reminder {
    key: String,
    title: String,
    body: String,
    /// Unix time in milliseconds.
    #[cfg_attr(not(windows), allow(dead_code))]
    at: i64,
}

/// Brings the window to the front and tells the page which reminder was opened.
#[cfg(any(windows, target_os = "linux"))]
fn open(app: &AppHandle, key: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    let _ = app.emit("reminder-open", key);
}

#[tauri::command]
pub async fn reminder_notify(app: AppHandle, reminder: Reminder) -> Result<(), String> {
    system::notify(app, reminder)
}

/// Replaces the reminders the system keeps for when the app is closed.
#[tauri::command]
pub async fn reminder_schedule(app: AppHandle, reminders: Vec<Reminder>) -> Result<(), String> {
    system::schedule(&app, &reminders)
}

#[cfg(windows)]
mod system {
    use super::{open, Reminder};
    use std::{
        collections::hash_map::DefaultHasher,
        hash::{Hash, Hasher},
        sync::Mutex,
        time::{SystemTime, UNIX_EPOCH},
    };
    use tauri::AppHandle;
    use windows::{
        core::{IInspectable, HSTRING},
        Data::Xml::Dom::XmlDocument,
        Foundation::{DateTime, TypedEventHandler},
        UI::Notifications::{
            ScheduledToastNotification, ToastNotification, ToastNotificationManager, ToastNotifier,
        },
    };

    /// Windows accepts 4096 scheduled notifications; the nearest ones are enough.
    const LIMIT: usize = 200;
    /// The open app shows a reminder on time and takes it out of the schedule. The system waits
    /// a little longer, so the same reminder is not shown twice.
    const GRACE_MS: i64 = 45_000;
    const MS_FROM_1601_TO_1970: i64 = 11_644_473_600_000;

    pub(super) const POWERSHELL: &str =
        "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe";

    /// A notification stops working when its object is dropped, so the last ones are kept.
    static SHOWN: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());

    /// The installer registers the app's identifier in its shortcut. A development build has no
    /// shortcut and borrows the identity of PowerShell.
    fn identity(app: &AppHandle) -> &str {
        if cfg!(debug_assertions) {
            POWERSHELL
        } else {
            &app.config().identifier
        }
    }

    fn notifier(identity: &str) -> windows::core::Result<ToastNotifier> {
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(identity))
    }

    fn escape(text: &str) -> String {
        text.chars()
            .filter(|char| !char.is_control())
            .flat_map(|char| match char {
                '&' => "&amp;".chars().collect::<Vec<_>>(),
                '<' => "&lt;".chars().collect(),
                '>' => "&gt;".chars().collect(),
                '"' => "&quot;".chars().collect(),
                other => vec![other],
            })
            .collect()
    }

    pub(super) fn markup(reminder: &Reminder) -> String {
        format!(
            "<toast scenario=\"reminder\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual><audio src=\"ms-winsoundevent:Notification.Reminder\"/></toast>",
            escape(&reminder.title),
            escape(&reminder.body)
        )
    }

    fn document(reminder: &Reminder) -> windows::core::Result<XmlDocument> {
        let document = XmlDocument::new()?;
        document.LoadXml(&HSTRING::from(markup(reminder)))?;
        Ok(document)
    }

    fn tag(key: &str) -> HSTRING {
        let mut hasher = DefaultHasher::new();
        key.hash(&mut hasher);
        HSTRING::from(format!("{:x}", hasher.finish()))
    }

    pub fn notify(app: AppHandle, reminder: Reminder) -> Result<(), String> {
        (|| -> windows::core::Result<()> {
            let toast = ToastNotification::CreateToastNotification(&document(&reminder)?)?;
            toast.SetTag(&tag(&reminder.key))?;
            let notifier = notifier(identity(&app))?;
            toast.Activated(&TypedEventHandler::<ToastNotification, IInspectable>::new(
                move |_, _| {
                    open(&app, &reminder.key);
                    Ok(())
                },
            ))?;
            notifier.Show(&toast)?;
            if let Ok(mut shown) = SHOWN.lock() {
                if shown.len() >= 20 {
                    shown.remove(0);
                }
                shown.push(toast);
            }
            Ok(())
        })()
        .map_err(|error| error.message())
    }

    pub fn schedule(app: &AppHandle, reminders: &[Reminder]) -> Result<(), String> {
        schedule_as(identity(app), reminders)
    }

    pub(super) fn schedule_as(identity: &str, reminders: &[Reminder]) -> Result<(), String> {
        (|| -> windows::core::Result<()> {
            let notifier = notifier(identity)?;
            for old in notifier.GetScheduledToastNotifications()? {
                if old.Group().is_ok_and(|group| group == "sloth-note") {
                    notifier.RemoveFromSchedule(&old)?;
                }
            }
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |time| time.as_millis() as i64);
            for reminder in reminders.iter().take(LIMIT) {
                let at = reminder.at + GRACE_MS;
                if at <= now + 1000 {
                    continue;
                }
                let toast = ScheduledToastNotification::CreateScheduledToastNotification(
                    &document(reminder)?,
                    DateTime {
                        UniversalTime: (at + MS_FROM_1601_TO_1970) * 10_000,
                    },
                )?;
                toast.SetTag(&tag(&reminder.key))?;
                toast.SetGroup(&HSTRING::from("sloth-note"))?;
                notifier.AddToSchedule(&toast)?;
            }
            Ok(())
        })()
        .map_err(|error| error.message())
    }
}

#[cfg(target_os = "linux")]
mod system {
    use super::{open, Reminder};
    use tauri::AppHandle;

    pub fn notify(app: AppHandle, reminder: Reminder) -> Result<(), String> {
        let handle = notify_rust::Notification::new()
            .appname("Sloth Note")
            .icon("sloth-note")
            .summary(&reminder.title)
            .body(&reminder.body)
            .action("default", &reminder.title)
            .show()
            .map_err(|error| error.to_string())?;
        // Waits for a click until the notification closes.
        std::thread::spawn(move || {
            handle.wait_for_action(|action| {
                if action == "default" {
                    open(&app, &reminder.key);
                }
            });
        });
        Ok(())
    }

    /// Linux desktops have no schedule that survives the app; reminders appear on the next start.
    pub fn schedule(_app: &AppHandle, _reminders: &[Reminder]) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
mod system {
    use super::Reminder;
    use tauri::AppHandle;

    pub fn notify(_app: AppHandle, _reminder: Reminder) -> Result<(), String> {
        Err("Android shows the reminders with its own alarms".into())
    }

    pub fn schedule(_app: &AppHandle, _reminders: &[Reminder]) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn a_task_text_cannot_change_the_notification() {
        let text = system::markup(&Reminder {
            key: "k".into(),
            title: "<b>\"A\" & B\u{7}".into(),
            body: "</text>".into(),
            at: 0,
        });
        assert!(text.contains("<text>&lt;b&gt;&quot;A&quot; &amp; B</text>"));
        assert!(text.contains("<text>&lt;/text&gt;</text>"));
    }
}
