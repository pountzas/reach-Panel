//! Speech-to-text helpers (companion Groq path; PC dictation uses Win+H).

#![allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_precision_loss,
    clippy::cast_possible_wrap,
    reason = "Groq STT encodes audio sample rates and HTTP timing as platform numeric types."
)]

pub(crate) mod events;
pub(crate) mod groq;
mod route;

use tauri::AppHandle;

pub fn init(_app_data_dir: &std::path::Path, _app: AppHandle) {}
