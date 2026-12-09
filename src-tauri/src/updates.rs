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

#[tauri::command]
pub fn update_restart(app: AppHandle) -> Result<(), String> {
    if update_environment(app.clone()) != UpdateEnvironment::Standalone {
        return Err("Automatic updates require an installed desktop build".into());
    }
    app.restart();
}
