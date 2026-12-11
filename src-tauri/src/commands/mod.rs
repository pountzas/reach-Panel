#![allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap,
    clippy::cast_precision_loss,
    clippy::needless_pass_by_value,
    reason = "Tauri command handlers are invoked with owned AppHandle/State params from the runtime."
)]

use serde::Serialize;

pub mod files;
pub mod input_preview;
pub mod install_prefs;
pub mod keyboard;
pub mod library;
pub mod mouse;
pub mod prediction;
pub mod profiles;
pub mod system;
pub mod teaching_pdf;
pub mod window;

#[derive(Debug, Serialize)]
pub(crate) struct CommandResult {
    pub success: bool,
    pub error: Option<String>,
}

pub(crate) fn ok() -> CommandResult {
    CommandResult {
        success: true,
        error: None,
    }
}

pub(crate) fn err(e: impl ToString) -> CommandResult {
    CommandResult {
        success: false,
        error: Some(e.to_string()),
    }
}
