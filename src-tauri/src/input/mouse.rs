use anyhow::{anyhow, Result};
use std::sync::Mutex;
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_ABSOLUTE,
    MOUSEEVENTF_HWHEEL, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MIDDLEDOWN,
    MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP,
    MOUSEEVENTF_VIRTUALDESK, MOUSEEVENTF_WHEEL, MOUSEINPUT, VK_LBUTTON, VK_RBUTTON,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetSystemMetrics, GetWindowRect, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN,
    SM_SWAPBUTTON, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
};

use super::cursor_highlight;

struct TrackpadGestureState {
    active: bool,
    last_good: Option<(i32, i32)>,
}

static TRACKPAD_GESTURE: Mutex<TrackpadGestureState> = Mutex::new(TrackpadGestureState {
    active: false,
    last_good: None,
});

fn send_mouse(
    flags: windows::Win32::UI::Input::KeyboardAndMouse::MOUSE_EVENT_FLAGS,
    data: i32,
) -> Result<()> {
    let input = INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dx: 0,
                dy: 0,
                mouseData: data as u32,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let sent = unsafe { SendInput(&[input], std::mem::size_of::<INPUT>() as i32) };
    if sent == 0 {
        return Err(anyhow!("SendInput mouse failed"));
    }
    Ok(())
}

fn virtual_screen_bounds() -> (i32, i32, i32, i32) {
    unsafe {
        let left = GetSystemMetrics(SM_XVIRTUALSCREEN);
        let top = GetSystemMetrics(SM_YVIRTUALSCREEN);
        let width = GetSystemMetrics(SM_CXVIRTUALSCREEN);
        let height = GetSystemMetrics(SM_CYVIRTUALSCREEN);
        (
            left,
            top,
            left + width.saturating_sub(1),
            top + height.saturating_sub(1),
        )
    }
}

fn clamp_to_virtual_screen(x: i32, y: i32) -> (i32, i32) {
    let (left, top, right, bottom) = virtual_screen_bounds();
    (x.clamp(left, right), y.clamp(top, bottom))
}

/// Move via `SendInput` absolute coords (not `SetCursorPos`).
///
/// After touchscreen input Windows sets `CURSOR_SUPPRESSED`; `SetCursorPos` keeps
/// the pointer invisible, while `SendInput` mouse moves restore it.
fn send_cursor_absolute(x: i32, y: i32) -> Result<()> {
    let (left, top, right, bottom) = virtual_screen_bounds();
    let width = (right - left).max(1);
    let height = (bottom - top).max(1);
    let dx = (i64::from(x - left) * 65535 / i64::from(width)) as i32;
    let dy = (i64::from(y - top) * 65535 / i64::from(height)) as i32;

    let input = INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dx,
                dy,
                mouseData: 0,
                dwFlags: MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let sent = unsafe { SendInput(&[input], std::mem::size_of::<INPUT>() as i32) };
    if sent == 0 {
        return Err(anyhow!("SendInput absolute mouse move failed"));
    }
    Ok(())
}

fn set_cursor_and_remember(x: i32, y: i32, state: &mut TrackpadGestureState) -> Result<()> {
    let (x, y) = clamp_to_virtual_screen(x, y);
    send_cursor_absolute(x, y)?;
    state.last_good = Some((x, y));
    cursor_highlight::nudge(x, y);
    Ok(())
}

fn point_in_window(hwnd: isize, point: POINT) -> bool {
    if hwnd == 0 {
        return false;
    }
    let mut rect = RECT::default();
    let ok = unsafe { GetWindowRect(HWND(hwnd as *mut core::ffi::c_void), &raw mut rect) };
    if ok.is_err() {
        return false;
    }
    point.x >= rect.left && point.x < rect.right && point.y >= rect.top && point.y < rect.bottom
}

/// Start a trackpad drag session. If Windows has already moved the cursor onto our
/// window (typical for touch), keep the last intentional position instead.
pub fn begin_trackpad_gesture(app_hwnd: isize) -> Result<()> {
    let mut state = TRACKPAD_GESTURE
        .lock()
        .map_err(|_| anyhow!("trackpad gesture lock poisoned"))?;

    let mut point = POINT::default();
    unsafe { GetCursorPos(&raw mut point)? };

    if point_in_window(app_hwnd, point) {
        if state.last_good.is_none() {
            // No prior injected position; fall back to OS cursor.
            state.last_good = Some((point.x, point.y));
        }
    } else {
        state.last_good = Some((point.x, point.y));
    }

    state.active = true;
    cursor_highlight::set_sticky(true);
    if let Some((x, y)) = state.last_good {
        cursor_highlight::nudge(x, y);
    }
    Ok(())
}

pub fn end_trackpad_gesture() -> Result<()> {
    let mut state = TRACKPAD_GESTURE
        .lock()
        .map_err(|_| anyhow!("trackpad gesture lock poisoned"))?;
    state.active = false;
    cursor_highlight::set_sticky(false);
    Ok(())
}

pub fn move_cursor_relative(dx: i32, dy: i32) -> Result<()> {
    let mut state = TRACKPAD_GESTURE
        .lock()
        .map_err(|_| anyhow!("trackpad gesture lock poisoned"))?;

    if state.active {
        let (base_x, base_y) = if let Some(pos) = state.last_good {
            pos
        } else {
            let mut point = POINT::default();
            unsafe { GetCursorPos(&raw mut point)? };
            (point.x, point.y)
        };
        return set_cursor_and_remember(base_x + dx, base_y + dy, &mut state);
    }

    let mut point = POINT::default();
    unsafe { GetCursorPos(&raw mut point)? };
    set_cursor_and_remember(point.x + dx, point.y + dy, &mut state)
}

pub fn move_cursor_absolute(x: i32, y: i32) -> Result<()> {
    let mut state = TRACKPAD_GESTURE
        .lock()
        .map_err(|_| anyhow!("trackpad gesture lock poisoned"))?;
    set_cursor_and_remember(x, y, &mut state)
}

pub fn get_cursor_position() -> Result<(i32, i32)> {
    let mut point = POINT::default();
    unsafe { GetCursorPos(&raw mut point)? };
    Ok((point.x, point.y))
}

/// True while the *logical* primary mouse button is held.
/// `GetAsyncKeyState` reads physical buttons, so honor the left-handed swap setting.
pub fn primary_mouse_button_down() -> bool {
    let swapped = unsafe { GetSystemMetrics(SM_SWAPBUTTON) } != 0;
    let vk = if swapped { VK_RBUTTON } else { VK_LBUTTON };
    unsafe { (GetAsyncKeyState(i32::from(vk.0)) as u16) & 0x8000 != 0 }
}

pub fn mouse_click(button: &str) -> Result<()> {
    let (down, up) = match button.to_lowercase().as_str() {
        "left" => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
        "right" => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
        "middle" => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
        _ => return Err(anyhow!("Unknown mouse button: {button}")),
    };
    send_mouse(down, 0)?;
    send_mouse(up, 0)?;
    Ok(())
}

pub fn mouse_double_click() -> Result<()> {
    mouse_click("left")?;
    mouse_click("left")?;
    Ok(())
}

pub fn mouse_scroll(delta: i32, horizontal: bool) -> Result<()> {
    let flags = if horizontal {
        MOUSEEVENTF_HWHEEL
    } else {
        MOUSEEVENTF_WHEEL
    };
    send_mouse(flags, delta)?;
    Ok(())
}
