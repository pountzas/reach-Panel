//! Windows taskbar button icon (`WM_SETICON` `ICON_BIG`).
//!
//! Tauri/wry's `set_icon` only applies `ICON_SMALL` (title bar / Alt+Tab small).
//! The taskbar button uses `ICON_BIG`. `WebView2` can reset icons after the webview HWND
//! exists, so callers re-apply on page load and window events (`icon_sync`).

use std::sync::OnceLock;

use tauri::utils::platform::WINDOWS_APP_ICON_RESOURCE_ID;
use windows::Win32::Foundation::{BOOL, HANDLE, HWND, LPARAM, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{EnumChildWindows, ICON_BIG, ICON_SMALL};

/// Resource id winres embeds from `bundle.icon` → `icons/icon.ico` (see tauri-build).
pub(crate) fn embedded_app_icon_resource_id() -> u16 {
    WINDOWS_APP_ICON_RESOURCE_ID
}

/// Raw handle bits (shared `HICON` from `LoadImageW` with `LR_SHARED`).
static EMBEDDED_APP_ICON: OnceLock<Result<usize, String>> = OnceLock::new();

#[cfg(test)]
static LOAD_EMBEDDED_APP_ICON_CALLS: std::sync::atomic::AtomicUsize =
    std::sync::atomic::AtomicUsize::new(0);

fn load_image_error_message(
    module: windows::Win32::Foundation::HMODULE,
    resource_id: u16,
    error: &windows::core::Error,
) -> String {
    use windows::core::PCWSTR;
    use windows::Win32::System::LibraryLoader::FindResourceW;
    use windows::Win32::UI::WindowsAndMessaging::RT_GROUP_ICON;

    let code = error.code().0 as u32;
    if code == 0 {
        let found = unsafe {
            let hresrc = FindResourceW(
                module,
                PCWSTR::from_raw(resource_id as usize as *const u16),
                RT_GROUP_ICON,
            );
            hresrc.0 as usize != 0
        };
        format!(
            "LoadImageW returned NULL without setting last error (resource id {resource_id}, FindResourceW found={found})"
        )
    } else {
        format!(
            "LoadImageW for embedded icon resource id {resource_id} failed: {error} (0x{code:08X})"
        )
    }
}

fn try_load_embedded_app_icon() -> Result<usize, String> {
    use windows::core::PCWSTR;
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::WindowsAndMessaging::{
        LoadImageW, IMAGE_ICON, LR_DEFAULTSIZE, LR_SHARED,
    };

    #[cfg(test)]
    LOAD_EMBEDDED_APP_ICON_CALLS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);

    let resource_id = embedded_app_icon_resource_id();

    unsafe {
        let module = GetModuleHandleW(None).map_err(|e| format!("GetModuleHandleW: {e}"))?;
        let icon = LoadImageW(
            module,
            PCWSTR::from_raw(resource_id as usize as *const u16),
            IMAGE_ICON,
            0,
            0,
            LR_DEFAULTSIZE | LR_SHARED,
        );
        match icon {
            Ok(handle) => Ok(handle.0 as usize),
            Err(e) => Err(load_image_error_message(module, resource_id, &e)),
        }
    }
}

fn embedded_app_icon_handle() -> Result<HANDLE, String> {
    let handle = match EMBEDDED_APP_ICON.get_or_init(try_load_embedded_app_icon) {
        Ok(handle) => *handle,
        Err(message) => return Err(message.clone()),
    };
    Ok(HANDLE(handle as *mut _))
}

fn set_icon_message(hwnd: HWND, icon: HANDLE, icon_type: isize) {
    use windows::Win32::UI::WindowsAndMessaging::{SendMessageW, WM_SETICON};

    unsafe {
        SendMessageW(
            hwnd,
            WM_SETICON,
            WPARAM(icon_type as usize),
            LPARAM(icon.0 as isize),
        );
    }
}

/// Apply bundled `icon.ico` to both taskbar (`ICON_BIG`) and window (`ICON_SMALL`) HWND slots.
pub(crate) fn apply_embedded_icons_to_hwnd(hwnd: HWND) -> Result<(), String> {
    let icon = embedded_app_icon_handle()?;
    set_icon_message(hwnd, icon, ICON_BIG as isize);
    set_icon_message(hwnd, icon, ICON_SMALL as isize);
    Ok(())
}

unsafe extern "system" fn enum_child_icon_proc(hwnd: HWND, _: LPARAM) -> BOOL {
    let _ = apply_embedded_icons_to_hwnd(hwnd);
    BOOL(1)
}

/// Apply to the root window and child HWNDs (`WebView2` host).
pub(crate) fn apply_embedded_icons_to_window_tree(root: HWND) -> Result<(), String> {
    apply_embedded_icons_to_hwnd(root)?;
    unsafe {
        let _ = EnumChildWindows(root, Some(enum_child_icon_proc), LPARAM(0));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::Ordering;

    #[test]
    fn embedded_app_icon_resource_id_matches_tauri_winres_slot() {
        assert_eq!(embedded_app_icon_resource_id(), 32512);
    }

    #[test]
    fn embedded_app_icon_load_runs_at_most_once_per_process() {
        let _ = embedded_app_icon_handle();
        let _ = embedded_app_icon_handle();
        assert_eq!(
            LOAD_EMBEDDED_APP_ICON_CALLS.load(Ordering::Relaxed),
            1,
            "LoadImageW path should run only on first use"
        );
    }
}
