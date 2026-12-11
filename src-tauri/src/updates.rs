use tauri::AppHandle;
#[cfg(target_os = "linux")]
use tauri::Manager;

#[derive(serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UpdateEnvironment {
    Standalone,
    Store,
    Unsupported,
}

#[tauri::command]
pub fn update_environment(_app: AppHandle) -> UpdateEnvironment {
    #[cfg(target_os = "linux")]
    if !cfg!(debug_assertions) && _app.env().appimage.is_some() {
        return UpdateEnvironment::Standalone;
    }
    #[cfg(target_os = "windows")]
    if cfg!(feature = "store") {
        return UpdateEnvironment::Store;
    } else if !cfg!(debug_assertions) {
        return UpdateEnvironment::Standalone;
    }

    UpdateEnvironment::Unsupported
}

#[tauri::command]
pub fn update_open_store(_app: AppHandle) -> Result<(), String> {
    #[cfg(all(target_os = "windows", feature = "store"))]
    {
        use tauri_plugin_opener::OpenerExt;
        _app.opener()
            .open_url("ms-windows-store://downloadsandupdates", None::<&str>)
            .map_err(|error| error.to_string())
    }
    #[cfg(not(all(target_os = "windows", feature = "store")))]
    Err("Microsoft Store build required".into())
}

#[cfg(target_os = "linux")]
const APPIMAGE_ENV_VARS: &[&str] = &[
    "APPDIR",
    "APPIMAGE",
    "ARGV0",
    "OWD",
    "GSETTINGS_SCHEMA_DIR",
    "GTK_PATH",
    "GTK_EXE_PREFIX",
    "GTK_IM_MODULE_FILE",
    "GDK_PIXBUF_MODULE_FILE",
    "QT_PLUGIN_PATH",
];

#[cfg(target_os = "linux")]
const PATH_LIST_ENV_VARS: &[&str] = &[
    "LD_LIBRARY_PATH",
    "XDG_DATA_DIRS",
    "XDG_CONFIG_DIRS",
    "PATH",
    "GI_TYPELIB_PATH",
];

/// Strips environment variables injected by the old AppImage FUSE mount so the
/// updated AppImage boots cleanly with its own mount point.
#[cfg(target_os = "linux")]
fn sanitize_appimage_env(
    vars: Vec<(std::ffi::OsString, std::ffi::OsString)>,
) -> Vec<(std::ffi::OsString, std::ffi::OsString)> {
    let appdir = vars
        .iter()
        .find(|(k, _)| k == "APPDIR")
        .map(|(_, v)| v.to_string_lossy().into_owned())
        .filter(|v| !v.is_empty());

    let mut clean = Vec::with_capacity(vars.len());
    for (key, value) in vars {
        let key_str = key.to_string_lossy();
        if APPIMAGE_ENV_VARS.contains(&key_str.as_ref()) {
            continue;
        }
        if let Some(ref mount) = appdir {
            let val_str = value.to_string_lossy();
            if PATH_LIST_ENV_VARS.contains(&key_str.as_ref()) {
                let filtered: Vec<&str> = val_str
                    .split(':')
                    .filter(|entry| !entry.is_empty() && !entry.starts_with(mount.as_str()))
                    .collect();
                if filtered.is_empty() {
                    continue;
                }
                clean.push((key, std::ffi::OsString::from(filtered.join(":"))));
                continue;
            }
            if val_str.starts_with(mount.as_str()) {
                continue;
            }
        }
        clean.push((key, value));
    }
    clean
}

/// On Linux AppImage, `app.restart()` spawns the new AppImage before the old process
/// exits, so `tauri-plugin-single-instance` intercepts the new instance and closes it
/// while the old instance is shutting down. Waiting for the current PID to exit before
/// `exec`ing the updated AppImage — with the stale FUSE environment stripped — avoids
/// both the single-instance race and stale `/tmp/.mount_*` library paths.
#[cfg(target_os = "linux")]
fn relaunch_linux_appimage(
    appimage: &std::ffi::OsStr,
    pid: u32,
) -> Result<(), String> {
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};

    let workdir = std::env::var_os("HOME")
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| std::ffi::OsString::from("/"));

    let script = concat!(
        "pid=\"$1\"; bin=\"$2\"; ",
        "i=0; while kill -0 \"$pid\" 2>/dev/null && [ \"$i\" -lt 200 ]; do sleep 0.05; i=$((i + 1)); done; ",
        "sleep 0.45; ",
        "[ -x \"$bin\" ] || chmod +x \"$bin\" 2>/dev/null || true; ",
        "if command -v setsid >/dev/null 2>&1; then exec setsid \"$bin\" </dev/null >/dev/null 2>&1; ",
        "else exec \"$bin\" </dev/null >/dev/null 2>&1; fi"
    );

    let mut cmd = Command::new("/bin/sh");
    cmd.arg("-c")
        .arg(script)
        .arg("sloth-relaunch")
        .arg(pid.to_string())
        .arg(appimage)
        .current_dir(workdir)
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .env_clear()
        .envs(sanitize_appimage_env(std::env::vars_os().collect()));

    cmd.spawn()
        .map(|_| ())
        .map_err(|error| format!("Failed to relaunch updated AppImage: {error}"))
}

#[cfg(target_os = "linux")]
pub(crate) fn restart_after_failure(app: &AppHandle) -> Result<(), String> {
    if let Some(appimage) = &app.env().appimage {
        relaunch_linux_appimage(appimage, std::process::id())?;
        app.exit(0);
    } else {
        app.request_restart();
    }
    Ok(())
}

#[tauri::command]
pub fn update_restart(app: AppHandle) -> Result<(), String> {
    if update_environment(app.clone()) != UpdateEnvironment::Standalone {
        return Err("Automatic updates require an installed desktop build".into());
    }
    #[cfg(target_os = "linux")]
    if let Some(appimage) = app.env().appimage.clone() {
        relaunch_linux_appimage(&appimage, std::process::id())?;
        // Return Ok to IPC first, then exit cleanly (with a hard-exit fallback so
        // the relaunch helper never stalls waiting for this PID to disappear).
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(120));
            handle.exit(0);
            std::thread::sleep(std::time::Duration::from_millis(800));
            std::process::exit(0);
        });
        return Ok(());
    }
    app.restart();
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use std::ffi::OsString;

    #[test]
    fn sanitize_strips_appimage_vars_and_mount_entries() {
        let input = vec![
            (OsString::from("APPDIR"), OsString::from("/tmp/.mount_Sloth123")),
            (OsString::from("APPIMAGE"), OsString::from("/home/user/SlothNote.AppImage")),
            (OsString::from("ARGV0"), OsString::from("/home/user/SlothNote.AppImage")),
            (OsString::from("OWD"), OsString::from("/home/user")),
            (
                OsString::from("LD_LIBRARY_PATH"),
                OsString::from("/tmp/.mount_Sloth123/usr/lib:/usr/local/lib"),
            ),
            (
                OsString::from("XDG_DATA_DIRS"),
                OsString::from("/tmp/.mount_Sloth123/usr/share:/usr/share"),
            ),
            (
                OsString::from("CUSTOM_MOUNT_VAR"),
                OsString::from("/tmp/.mount_Sloth123/something"),
            ),
            (OsString::from("HOME"), OsString::from("/home/user")),
            (OsString::from("DISPLAY"), OsString::from(":0")),
        ];

        let out = sanitize_appimage_env(input);
        let map: std::collections::HashMap<String, String> = out
            .into_iter()
            .map(|(k, v)| (k.to_string_lossy().into_owned(), v.to_string_lossy().into_owned()))
            .collect();

        assert!(!map.contains_key("APPDIR"));
        assert!(!map.contains_key("APPIMAGE"));
        assert!(!map.contains_key("ARGV0"));
        assert!(!map.contains_key("OWD"));
        assert!(!map.contains_key("CUSTOM_MOUNT_VAR"));
        assert_eq!(map.get("LD_LIBRARY_PATH").map(String::as_str), Some("/usr/local/lib"));
        assert_eq!(map.get("XDG_DATA_DIRS").map(String::as_str), Some("/usr/share"));
        assert_eq!(map.get("HOME").map(String::as_str), Some("/home/user"));
        assert_eq!(map.get("DISPLAY").map(String::as_str), Some(":0"));
    }

    #[test]
    fn sanitize_drops_path_list_var_when_only_appdir_entries_exist() {
        let input = vec![
            (OsString::from("APPDIR"), OsString::from("/tmp/.mount_Sloth123")),
            (
                OsString::from("LD_LIBRARY_PATH"),
                OsString::from("/tmp/.mount_Sloth123/usr/lib"),
            ),
        ];
        let out = sanitize_appimage_env(input);
        assert!(out.is_empty());
    }
}
