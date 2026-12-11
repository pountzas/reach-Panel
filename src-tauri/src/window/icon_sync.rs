//! Re-apply Windows HWND icons when `WebView2` creates or reparents child windows.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::webview::{PageLoadEvent, PageLoadPayload};
use tauri::{Manager, Runtime, Webview, WebviewWindow, WindowEvent};

use super::taskbar_icon;

static EMBEDDED_ICONS_APPLIED: AtomicBool = AtomicBool::new(false);
static EMBEDDED_ICON_FAILURE_LOGGED: AtomicBool = AtomicBool::new(false);

fn log_embedded_icon_failure_throttled(message: &str) {
    if !EMBEDDED_ICON_FAILURE_LOGGED.swap(true, Ordering::Relaxed) {
        log::warn!("Failed to apply embedded window icons: {message}");
    }
}

pub(crate) fn try_apply_embedded_window_icons<R: Runtime>(window: &WebviewWindow<R>) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = windows::Win32::Foundation::HWND(hwnd.0);
    match taskbar_icon::apply_embedded_icons_to_window_tree(hwnd) {
        Ok(()) => {
            EMBEDDED_ICONS_APPLIED.store(true, Ordering::Relaxed);
        }
        Err(e) => log_embedded_icon_failure_throttled(&e),
    }
}

pub(crate) fn on_app_page_load(webview: &Webview, payload: &PageLoadPayload<'_>) {
    if payload.event() != PageLoadEvent::Finished {
        return;
    }
    let app = webview.app_handle();
    if let Some(window) = app.get_webview_window("main") {
        try_apply_embedded_window_icons(&window);
    }
}

pub(crate) fn register_main_window_icon_sync<R: Runtime>(window: WebviewWindow<R>) {
    let window_for_events = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Focused(true) => try_apply_embedded_window_icons(&window_for_events),
        WindowEvent::Resized(_) if !EMBEDDED_ICONS_APPLIED.load(Ordering::Relaxed) => {
            try_apply_embedded_window_icons(&window_for_events);
        }
        _ => {}
    });

    try_apply_embedded_window_icons(&window);
}
