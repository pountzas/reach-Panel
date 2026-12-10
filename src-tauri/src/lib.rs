#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap,
    clippy::cast_precision_loss,
    clippy::needless_pass_by_value,
    reason = "Tauri command handlers are invoked with owned AppHandle/State params from the runtime."
)]
mod commands;
#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap,
    clippy::needless_pass_by_value,
    reason = "Companion WebSocket dispatch passes owned handles and JSON-derived values between threads."
)]
mod companion;
#[allow(
    clippy::cast_sign_loss,
    clippy::cast_possible_truncation,
    reason = "SQLite row values are read as i64 then narrowed after validation."
)]
mod db;
#[allow(
    clippy::needless_pass_by_value,
    reason = "Diagnostics helpers accept owned paths and handles from setup and logging hooks."
)]
mod diagnostics;
#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap,
    clippy::cast_precision_loss,
    clippy::needless_pass_by_value,
    reason = "Win32 keyboard, mouse, and capture APIs use fixed-width C integers."
)]
mod input;
mod install_prefs;
mod language;
mod logging;
mod music;
mod prediction;
mod profiles;
mod services;
mod startup;
#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_precision_loss,
    clippy::cast_possible_wrap,
    reason = "Groq STT encodes audio sample rates and HTTP timing as platform numeric types."
)]
mod stt;
mod teaching_pdf;
#[allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    reason = "PDF user-space coordinates are stored as f32 points in the file format."
)]
mod teaching_pdf_appearances;
#[allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_possible_wrap,
    clippy::unnecessary_wraps,
    reason = "Reach PDF layout maps between PDF points and logical pixels."
)]
mod teaching_pdf_reach;
#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap,
    clippy::cast_precision_loss,
    clippy::needless_pass_by_value,
    reason = "Win32 monitor, taskbar, and HWND APIs use platform integer widths."
)]
mod window;

#[cfg(not(target_os = "windows"))]
compile_error!("ReachPanel is Windows-only. macOS is not supported.");

use db::Database;
use prediction::ensure_english_pack;
use profiles::ProfileStore;
use tauri::Manager;

pub(crate) struct AppState {
    pub(crate) db: Database,
    pub(crate) profiles: ProfileStore,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
#[allow(
    clippy::too_many_lines,
    reason = "Tauri builder setup wires plugins, state, and platform hooks in one place."
)]
pub fn run() {
    crate::diagnostics::install_panic_hook();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            startup::on_second_instance(app);
        }))
        .on_page_load(|webview, payload| {
            window::icon_sync::on_app_page_load(webview, payload);
            if let Some(window) = webview.app_handle().get_webview_window(webview.label()) {
                crate::diagnostics::register_process_failed(&window);
            }
        })
        .plugin(crate::logging::plugin())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .setup(|app| {
            crate::diagnostics::on_setup(app);
            let app_data_dir = app.path().app_data_dir().map_err(|e| {
                crate::diagnostics::log_setup_error(format!("failed to resolve app data dir: {e}"))
            })?;
            let db = Database::new(app_data_dir.clone()).map_err(|e| {
                crate::diagnostics::log_setup_error(format!("failed to initialize database: {e}"))
            })?;
            let profiles = ProfileStore::new(&app_data_dir).map_err(|e| {
                crate::diagnostics::log_setup_error(format!(
                    "failed to initialize profile store: {e}"
                ))
            })?;
            profiles.ensure_default_profile_file(&db).map_err(|e| {
                crate::diagnostics::log_setup_error(format!(
                    "failed to load default profile file: {e}"
                ))
            })?;
            app.manage(AppState { db, profiles });

            match companion::CompanionBridge::new(&app_data_dir) {
                Ok(bridge) => {
                    // Default off — user starts from Settings → Companion.
                    app.manage(bridge);
                }
                Err(e) => {
                    crate::diagnostics::log_setup_error(format!(
                        "Failed to initialize companion bridge: {e}"
                    ));
                    return Err(e.into());
                }
            }

            {
                let state = app.state::<AppState>();
                if let Err(e) = ensure_english_pack(app.handle(), &state.db) {
                    log::error!("Failed to install bundled English word pack: {e}");
                }
            }

            stt::init(&app_data_dir, app.handle().clone());

            startup::open_main_window(app.handle());
            crate::logging::log_session_start(app);
            if let Ok(log_dir) = app.path().app_log_dir() {
                crate::diagnostics::breadcrumbs::start(log_dir);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::keyboard::cmd_press_key,
            commands::keyboard::cmd_launch_windows_voice_typing,
            commands::keyboard::cmd_type_text,
            commands::keyboard::cmd_get_keyboard_layout,
            commands::keyboard::cmd_get_keyboard_state,
            commands::input_preview::cmd_set_input_preview_enabled,
            commands::input_preview::cmd_subscribe_input_preview,
            commands::keyboard::cmd_get_input_focused,
            commands::keyboard::cmd_set_system_language,
            commands::keyboard::cmd_get_input_methods,
            commands::keyboard::cmd_set_input_method,
            commands::keyboard::cmd_get_layout_key_labels,
            commands::keyboard::cmd_translate_layout_key,
            commands::keyboard::cmd_reset_layout_compose_state,
            commands::mouse::cmd_move_cursor_relative,
            commands::mouse::cmd_trackpad_gesture_begin,
            commands::mouse::cmd_trackpad_gesture_end,
            commands::mouse::cmd_get_cursor_position,
            commands::mouse::cmd_primary_mouse_button_down,
            commands::mouse::cmd_mouse_click,
            commands::mouse::cmd_mouse_double_click,
            commands::mouse::cmd_mouse_scroll,
            commands::window::cmd_list_monitors,
            commands::window::cmd_get_main_window_monitor,
            commands::window::cmd_apply_window_layout,
            commands::window::cmd_animate_window_layout,
            commands::window::cmd_set_always_on_top,
            commands::input_preview::cmd_exclude_window_from_capture,
            commands::window::cmd_set_window_focusable,
            commands::window::cmd_expand_window_for_mode_menu,
            commands::install_prefs::cmd_get_focus_mode_hidden_tip_dismissed,
            commands::install_prefs::cmd_set_focus_mode_hidden_tip_dismissed,
            commands::profiles::cmd_get_profiles,
            commands::profiles::cmd_list_profile_files,
            commands::profiles::cmd_get_active_profile_file,
            commands::profiles::cmd_load_profile_file,
            commands::profiles::cmd_save_active_profile_file,
            commands::profiles::cmd_create_profile_file,
            commands::profiles::cmd_delete_profile_file,
            commands::profiles::cmd_wipe_active_profile,
            commands::keyboard::cmd_get_windows_ui_language,
            commands::files::cmd_pick_music_song_file,
            commands::files::cmd_pick_teaching_pdf,
            commands::library::cmd_read_music_file,
            commands::teaching_pdf::cmd_read_teaching_pdf,
            commands::library::cmd_list_imported_songs,
            commands::library::cmd_upsert_imported_song,
            commands::library::cmd_delete_imported_song,
            commands::teaching_pdf::cmd_list_teaching_pdfs,
            commands::teaching_pdf::cmd_save_teaching_pdfs,
            commands::teaching_pdf::cmd_ensure_teaching_reach_pdf,
            commands::teaching_pdf::cmd_read_teaching_reach_annotations,
            commands::teaching_pdf::cmd_write_teaching_reach_annotations,
            commands::teaching_pdf::cmd_delete_teaching_reach_pdf,
            commands::files::cmd_pick_teaching_reach_export_path,
            commands::teaching_pdf::cmd_export_teaching_reach_pdf,
            commands::library::cmd_list_custom_language_packs,
            commands::library::cmd_upsert_custom_language_pack,
            commands::library::cmd_delete_custom_language_pack,
            commands::profiles::cmd_update_profile_settings,
            commands::system::cmd_open_windows_settings,
            commands::system::cmd_get_log_dir,
            commands::system::cmd_open_log_dir,
            commands::system::cmd_collect_diagnostics,
            commands::system::cmd_diagnostics_upload_available,
            commands::system::cmd_send_diagnostics,
            commands::window::cmd_set_taskbar_position,
            commands::window::cmd_get_taskbar_position,
            commands::prediction::cmd_get_suggestions,
            commands::prediction::cmd_record_word,
            commands::prediction::cmd_list_word_packs,
            commands::prediction::cmd_install_word_pack,
            commands::prediction::cmd_uninstall_word_pack,
            companion::cmd_companion_start,
            companion::cmd_companion_stop,
            companion::cmd_companion_status,
            companion::cmd_companion_pairing_payload,
            companion::cmd_companion_refresh_pairing,
            companion::cmd_companion_list_devices,
            companion::cmd_companion_revoke_device,
            crate::diagnostics::breadcrumbs::cmd_record_breadcrumb,
            #[cfg(debug_assertions)]
            crate::diagnostics::cmd_debug_panic,
        ])
        .build(tauri::generate_context!())
        .unwrap_or_else(|e| {
            // Process entry: no caller to return to; exit instead of panicking.
            log::error!("error while running tauri application: {e}");
            std::process::exit(1);
        })
        .run(|app, event| {
            if matches!(
                event,
                tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }
            ) {
                crate::diagnostics::breadcrumbs::flush();
            }
            crate::diagnostics::on_run_event(app, &event);
        });
}

#[cfg(test)]
mod vendored_deps {
    use std::fs;
    use std::path::PathBuf;

    fn package_block<'a>(lock: &'a str, name: &str) -> Option<&'a str> {
        let needle = format!("[[package]]\nname = \"{name}\"");
        let start = lock.find(&needle)?;
        let rest = &lock[start..];
        let end = rest[1..]
            .find("\n\n[[package]]")
            .map_or(rest.len(), |i| i + 1);
        Some(&rest[..end])
    }

    #[test]
    fn cargo_lock_keeps_vendored_softbuffer_and_tauri_runtime_wry() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("Cargo.lock");
        let lock = fs::read_to_string(path).expect("Cargo.lock");
        for pkg in ["softbuffer", "tauri-runtime-wry"] {
            let block = package_block(&lock, pkg).unwrap_or_else(|| panic!("missing {pkg}"));
            assert!(
                !block.contains("source ="),
                "{pkg} must resolve from vendor/ (no crates.io source line)"
            );
        }
    }
}
