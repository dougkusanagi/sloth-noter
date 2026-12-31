use std::{cell::Cell, rc::Rc, sync::Mutex, time::Duration};
use tauri::{Manager, WebviewWindow, Window};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};
use webkit2gtk::{
    gio, glib, glib::prelude::Cast, PermissionRequestExt, SettingsExt, UserMediaPermissionRequest,
    UserMediaPermissionRequestExt, WebViewExt,
};

#[derive(Clone, Copy, Default, PartialEq, Eq)]
enum Renderer {
    #[default]
    Responsive,
    Unresponsive,
    Terminated,
}

#[derive(Default)]
pub struct Recovery {
    renderer: Renderer,
    dialog_open: bool,
    checking_close: bool,
}

pub fn watch(window: WebviewWindow) -> tauri::Result<()> {
    let view_window = window.clone();
    window.with_webview(move |platform| {
        let view = platform.inner();
        if let Some(settings) = WebViewExt::settings(&view) {
            settings.set_enable_media_stream(true);
        }
        view.connect_permission_request(|view, request| {
            let Some(media) = request.downcast_ref::<UserMediaPermissionRequest>() else {
                return false;
            };
            let local = view
                .uri()
                .is_some_and(|uri| uri.starts_with("tauri://localhost/"));
            if local
                && media.is_for_audio_device()
                && !media.is_for_video_device()
                && crate::voice::take_mic_request()
            {
                request.allow();
            } else {
                request.deny();
            }
            true
        });
        let window = view_window.clone();
        view.connect_is_web_process_responsive_notify(move |view| {
            set_responsive(&window, view.is_web_process_responsive());
        });
        view.connect_web_process_terminated(move |_, reason| {
            eprintln!("Sloth Note: WebKit process terminated ({reason:?})");
            let recovery = view_window.state::<Mutex<Recovery>>();
            recovery
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .renderer = Renderer::Terminated;
            let _ = view_window.set_decorations(true);
            offer_recovery(&view_window);
        });
    })
}

fn set_responsive(window: &WebviewWindow, responsive: bool) {
    let recovery = window.state::<Mutex<Recovery>>();
    let mut state = recovery.lock().unwrap_or_else(|error| error.into_inner());
    let next = if responsive {
        Renderer::Responsive
    } else {
        Renderer::Unresponsive
    };
    if state.renderer == Renderer::Terminated || state.renderer == next {
        return;
    }
    state.renderer = next;
    drop(state);
    if !responsive {
        eprintln!("Sloth Note: WebKit process is unresponsive");
    }
    // Let the system draw a close button while the web controls cannot run.
    let _ = window.set_decorations(!responsive);
}

pub fn close_requested(window: &Window, api: &tauri::CloseRequestApi) {
    let Some(webview) = window.get_webview_window(window.label()) else {
        return;
    };
    let recovery = window.state::<Mutex<Recovery>>();
    let mut state = recovery.lock().unwrap_or_else(|error| error.into_inner());
    if state.renderer != Renderer::Responsive {
        drop(state);
        api.prevent_close();
        offer_recovery(&webview);
    } else if !state.checking_close {
        state.checking_close = true;
        drop(state);
        // Tauri's normal close handler still gets a chance to save. WebKit may not
        // report a hung renderer here, so independently check that it can run JS.
        check_close_response(webview);
    }
}

fn check_close_response(window: WebviewWindow) {
    let probe_window = window.clone();
    let result = window.with_webview(move |platform| {
        let responded = Rc::new(Cell::new(false));
        let reply = responded.clone();
        let window = probe_window.clone();
        platform.inner().evaluate_javascript(
            "1",
            None,
            None,
            None::<&gio::Cancellable>,
            move |result| {
                if result.is_ok() {
                    reply.set(true);
                    set_responsive(&window, true);
                }
            },
        );
        glib::timeout_add_local_once(Duration::from_secs(4), move || {
            let recovery = probe_window.state::<Mutex<Recovery>>();
            let mut state = recovery.lock().unwrap_or_else(|error| error.into_inner());
            state.checking_close = false;
            if !responded.get()
                && state.renderer != Renderer::Terminated
                && probe_window
                    .get_webview_window(probe_window.label())
                    .is_some()
            {
                drop(state);
                set_responsive(&probe_window, false);
                offer_recovery(&probe_window);
            }
        });
    });
    if result.is_err() {
        let recovery = window.state::<Mutex<Recovery>>();
        recovery
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .checking_close = false;
    }
}

fn offer_recovery(window: &WebviewWindow) {
    let recovery = window.state::<Mutex<Recovery>>();
    let mut state = recovery.lock().unwrap_or_else(|error| error.into_inner());
    if state.dialog_open {
        return;
    }
    state.dialog_open = true;
    let message = if state.renderer == Renderer::Terminated {
        "A interface do Sloth Note foi interrompida."
    } else {
        "A interface do Sloth Note está demorando para responder."
    };
    drop(state);

    const REOPEN: &str = "Reabrir notas";
    const CLOSE: &str = "Fechar aplicativo";
    let target = window.clone();
    window
        .dialog()
        .message(format!(
            "{message}\n\nAo reabrir ou fechar, as alterações que ainda estavam sendo salvas podem ser perdidas."
        ))
        .title("Sloth Note")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            REOPEN.into(),
            CLOSE.into(),
            "Aguardar".into(),
        ))
        .parent(window)
        .show_with_result(move |result| {
            let recovery = target.state::<Mutex<Recovery>>();
            recovery.lock().unwrap_or_else(|error| error.into_inner()).dialog_open = false;
            match result {
                MessageDialogResult::Custom(label) if label == REOPEN => {
                    if let Err(error) = crate::updates::restart_after_failure(target.app_handle()) {
                        eprintln!("Sloth Note: {error}");
                        target.dialog()
                            .message("Não foi possível reabrir o aplicativo. Feche-o e abra o Sloth Note novamente pelo menu do sistema.")
                            .title("Sloth Note")
                            .kind(MessageDialogKind::Error)
                            .parent(&target)
                            .show(|_| {});
                    }
                }
                MessageDialogResult::Custom(label) if label == CLOSE => {
                    let _ = target.destroy();
                }
                _ => {}
            }
        });
}
