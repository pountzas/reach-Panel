//! Platform keyboard/mouse injection and focus tracking (Windows).

#![allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap,
    clippy::cast_precision_loss,
    clippy::needless_pass_by_value,
    reason = "Win32 keyboard, mouse, and capture APIs use fixed-width C integers."
)]

mod cursor_highlight;
pub mod focus_target;
pub mod input_preview;
mod keyboard;
mod mouse;
mod pc_mic;
mod voice_typing;

pub use pc_mic::{launch_pc_mic_tap, pc_mic_config_from_settings, PcMicConfig};
mod wgc_capture;

pub use keyboard::*;
pub use mouse::*;
