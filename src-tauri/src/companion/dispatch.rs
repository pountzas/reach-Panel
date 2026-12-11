use super::protocol::Envelope;
use crate::db::Database;
use crate::input::{
    get_input_methods, get_keyboard_state, mouse_click, mouse_double_click, mouse_scroll,
    move_cursor_absolute, move_cursor_relative, press_combo, press_key, set_input_method_by_hkl,
    type_text, KeyPressRequest,
};
use crate::prediction::{get_suggestions, record_usage};
use crate::profiles::INTERNAL_PROFILE_ID;
use crate::services::build_profile_snapshot;
use tauri::{AppHandle, Emitter, Manager};

fn payload_i32(payload: &serde_json::Value, field: &str) -> Result<i32, String> {
    let raw = payload
        .get(field)
        .and_then(serde_json::Value::as_i64)
        .unwrap_or(0);
    i32::try_from(raw).map_err(|_| format!("{field} out of range"))
}

fn optional_payload_u32(payload: &serde_json::Value, field: &str) -> Option<u32> {
    payload
        .get(field)
        .and_then(serde_json::Value::as_u64)
        .and_then(|v| u32::try_from(v).ok())
}

fn active_typing_language(db: &Database, fallback: &str) -> String {
    db.get_profile_by_id(INTERNAL_PROFILE_ID)
        .ok()
        .flatten()
        .and_then(|p| {
            serde_json::from_str::<serde_json::Value>(&p.settings_json)
                .ok()
                .and_then(|v| {
                    v.get("typingLanguage")
                        .and_then(|t| t.as_str())
                        .map(std::string::ToString::to_string)
                })
        })
        .unwrap_or_else(|| fallback.to_string())
}

fn persist_typing_language(app: &AppHandle, db: &Database, lang_tag: &str) -> Result<(), String> {
    let profile = db
        .get_profile_by_id(INTERNAL_PROFILE_ID)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Active profile not found".to_string())?;
    let mut settings: serde_json::Value =
        serde_json::from_str(&profile.settings_json).unwrap_or_else(|_| serde_json::json!({}));
    if let Some(obj) = settings.as_object_mut() {
        obj.insert(
            "typingLanguage".into(),
            serde_json::Value::String(lang_tag.to_string()),
        );
    } else {
        settings = serde_json::json!({ "typingLanguage": lang_tag });
    }
    let json = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
    let previous_json = profile.settings_json.clone();
    db.update_profile_settings(INTERNAL_PROFILE_ID, &json)
        .map_err(|e| e.to_string())?;
    // Same durable path as cmd_update_profile_settings — profile JSON file is
    // re-imported over SQLite on host start.
    if let Some(state) = app.try_state::<crate::AppState>() {
        if let Err(e) = state.profiles.save_active_profile(&state.db) {
            let _ = db.update_profile_settings(INTERNAL_PROFILE_ID, &previous_json);
            return Err(e.to_string());
        }
    }
    let _ = app.emit(
        "profile-updated",
        serde_json::json!({ "source": "companion" }),
    );
    Ok(())
}

/// Handle an authenticated companion message. Returns response envelopes (0+).
#[allow(
    clippy::too_many_lines,
    reason = "Companion message dispatch matches one arm per wire protocol message type."
)]
pub fn handle_message(app: &AppHandle, db: &Database, env: &Envelope) -> Vec<Envelope> {
    let id = env.id.clone();
    match env.msg_type.as_str() {
        "ping" => {
            let t = env
                .payload
                .get("t")
                .cloned()
                .unwrap_or(serde_json::json!(null));
            vec![Envelope::reply(id, "pong", serde_json::json!({ "t": t }))]
        }
        "key.press" => match serde_json::from_value::<KeyPressRequest>(env.payload.clone()) {
            Ok(req) => match press_key(req) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
            },
            Err(e) => vec![Envelope::error(id, "bad_payload", e.to_string())],
        },
        "text.type" => {
            let text = env
                .payload
                .get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            match type_text(text) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
            }
        }
        "key.combo" => {
            let keys: Vec<String> = env
                .payload
                .get("keys")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            match press_combo(keys) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
            }
        }
        "mouse.moveRel" => {
            let dx = env
                .payload
                .get("dx")
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(0) as i32;
            let dy = env
                .payload
                .get("dy")
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(0) as i32;
            match move_cursor_relative(dx, dy) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
            }
        }
        "mouse.moveAbs" => {
            let x = env
                .payload
                .get("x")
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(0) as i32;
            let y = env
                .payload
                .get("y")
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(0) as i32;
            match move_cursor_absolute(x, y) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
            }
        }
        "mouse.click" => {
            let button = env
                .payload
                .get("button")
                .and_then(|v| v.as_str())
                .unwrap_or("left");
            match mouse_click(button) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
            }
        }
        "mouse.doubleClick" => match mouse_double_click() {
            Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
            Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
        },
        "mouse.scroll" => {
            let delta = env
                .payload
                .get("delta")
                .and_then(serde_json::Value::as_i64)
                .unwrap_or(0) as i32;
            let horizontal = env
                .payload
                .get("horizontal")
                .and_then(serde_json::Value::as_bool)
                .unwrap_or(false);
            match mouse_scroll(delta, horizontal) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "input_failed", e.to_string())],
            }
        }
        "predict.query" => {
            let profile_id = env
                .payload
                .get("profileId")
                .and_then(|v| v.as_str())
                .unwrap_or(INTERNAL_PROFILE_ID);
            let prefix = env
                .payload
                .get("prefix")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let language = env
                .payload
                .get("language")
                .and_then(|v| v.as_str())
                .unwrap_or("en");
            match get_suggestions(db, profile_id, prefix, language, 5) {
                Ok(suggestions) => vec![Envelope::reply(
                    id,
                    "predict.suggestions",
                    serde_json::json!({ "suggestions": suggestions }),
                )],
                Err(e) => vec![Envelope::error(id, "predict_failed", e.to_string())],
            }
        }
        "predict.record" => {
            let profile_id = env
                .payload
                .get("profileId")
                .and_then(|v| v.as_str())
                .unwrap_or(INTERNAL_PROFILE_ID);
            let word = env
                .payload
                .get("word")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let language = env
                .payload
                .get("language")
                .and_then(|v| v.as_str())
                .unwrap_or("en");
            match record_usage(db, profile_id, word, language) {
                Ok(()) => vec![Envelope::reply(id, "ok", serde_json::json!({}))],
                Err(e) => vec![Envelope::error(id, "predict_failed", e.to_string())],
            }
        }
        "profile.snapshot" => {
            let profile_id = env
                .payload
                .get("profileId")
                .and_then(|v| v.as_str())
                .unwrap_or(INTERNAL_PROFILE_ID);
            match build_profile_snapshot(db, profile_id) {
                Ok(snapshot) => match serde_json::to_value(snapshot) {
                    Ok(payload) => {
                        vec![Envelope::reply(id, "profile.snapshot.ok", payload)]
                    }
                    Err(e) => vec![Envelope::error(id, "snapshot_failed", e.to_string())],
                },
                Err(e) => vec![Envelope::error(id, "snapshot_failed", e)],
            }
        }
        "dictation.start" => {
            let language = env
                .payload
                .get("language")
                .and_then(|v| v.as_str())
                .unwrap_or("en");
            let sample_rate = env
                .payload
                .get("sampleRate")
                .and_then(serde_json::Value::as_u64)
                .map(|v| v as u32);
            match super::dictation::start(language, sample_rate, db) {
                Ok(payload) => vec![Envelope::reply(id, "dictation.started", payload)],
                Err(e) => vec![Envelope::error(id, "dictation_failed", e)],
            }
        }
        "audio.chunk" => match super::dictation::push_chunk(&env.payload, app, db) {
            Ok(events) => {
                let mut out = vec![Envelope::reply(id.clone(), "ok", serde_json::json!({}))];
                for event in events {
                    let msg_type = event
                        .get("type")
                        .and_then(|v| v.as_str())
                        .unwrap_or("dictation.partial");
                    let text = event.get("text").cloned().unwrap_or(serde_json::json!(""));
                    let is_final = event
                        .get("isFinal")
                        .and_then(serde_json::Value::as_bool)
                        .unwrap_or(false);
                    out.push(Envelope::event(
                        msg_type,
                        serde_json::json!({ "text": text, "isFinal": is_final }),
                    ));
                }
                out
            }
            Err(e) => vec![Envelope::error(id, "dictation_failed", e)],
        },
        "dictation.stop" => {
            // Optional final encoded blob in stop payload.
            if env.payload.get("data").and_then(|v| v.as_str()).is_some() {
                if let Err(e) = super::dictation::push_chunk(&env.payload, app, db) {
                    return vec![Envelope::error(id, "dictation_failed", e)];
                }
            }
            match super::dictation::stop(app, db) {
                Ok(payload) => vec![Envelope::reply(id, "dictation.final", payload)],
                Err(e) => vec![Envelope::error(id, "dictation_failed", e)],
            }
        }
        "keyboard.languages" => {
            let methods = get_input_methods();
            let state = get_keyboard_state();
            let typing_language = active_typing_language(db, &state.system_language);
            match serde_json::to_value(&methods) {
                Ok(methods_json) => vec![Envelope::reply(
                    id,
                    "keyboard.languages.ok",
                    serde_json::json!({
                        "methods": methods_json,
                        "activeHkl": state.system_hkl,
                        "typingLanguage": typing_language,
                    }),
                )],
                Err(e) => vec![Envelope::error(id, "languages_failed", e.to_string())],
            }
        }
        "keyboard.setLanguage" => {
            let Some(hkl) = env.payload.get("hkl").and_then(serde_json::Value::as_u64) else {
                return vec![Envelope::error(id, "bad_payload", "hkl is required")];
            };
            let methods = get_input_methods();
            let Some(method) = methods.into_iter().find(|m| m.hkl == hkl) else {
                return vec![Envelope::error(
                    id,
                    "input_failed",
                    "Input method not found",
                )];
            };
            let previous_hkl = get_keyboard_state().system_hkl;
            if let Err(e) = set_input_method_by_hkl(hkl) {
                return vec![Envelope::error(id, "input_failed", e.to_string())];
            }
            if let Err(e) = persist_typing_language(app, db, &method.lang_tag) {
                if previous_hkl != 0 && previous_hkl != hkl {
                    let _ = set_input_method_by_hkl(previous_hkl);
                }
                return vec![Envelope::error(id, "persist_failed", e)];
            }
            vec![Envelope::reply(
                id,
                "keyboard.setLanguage.ok",
                serde_json::json!({
                    "hkl": method.hkl,
                    "langTag": method.lang_tag,
                    "layoutName": method.layout_name,
                    "klid": method.klid,
                }),
            )]
        }
        other => vec![Envelope::error(
            id,
            "unknown_type",
            format!("Unsupported message type: {other}"),
        )],
    }
}

fn mouse_move_rel_coords(payload: &serde_json::Value) -> Result<(i32, i32), String> {
    let dx = payload_i32(payload, "dx")?;
    let dy = payload_i32(payload, "dy")?;
    Ok((dx, dy))
}

fn mouse_move_abs_coords(payload: &serde_json::Value) -> Result<(i32, i32), String> {
    let x = payload_i32(payload, "x")?;
    let y = payload_i32(payload, "y")?;
    Ok((x, y))
}

#[cfg(test)]
mod payload_range_tests {
    use super::{mouse_move_abs_coords, mouse_move_rel_coords, optional_payload_u32, payload_i32};

    fn overflow_i64() -> i64 {
        i64::from(i32::MAX) + 1
    }

    #[test]
    fn payload_i32_rejects_dx_out_of_range() {
        let payload = serde_json::json!({ "dx": overflow_i64(), "dy": 0 });
        assert_eq!(
            payload_i32(&payload, "dx").unwrap_err(),
            "dx out of range"
        );
    }

    #[test]
    fn payload_i32_rejects_negative_dy_out_of_range() {
        let payload = serde_json::json!({ "dx": 0, "dy": i64::from(i32::MIN) - 1 });
        assert_eq!(
            payload_i32(&payload, "dy").unwrap_err(),
            "dy out of range"
        );
    }

    #[test]
    fn optional_payload_u32_rejects_sample_rate_overflow() {
        let payload = serde_json::json!({ "sampleRate": u64::from(u32::MAX) + 1 });
        assert!(optional_payload_u32(&payload, "sampleRate").is_none());
    }

    #[test]
    fn mouse_move_rel_coords_rejects_overflow() {
        let payload = serde_json::json!({ "dx": overflow_i64(), "dy": 0 });
        assert_eq!(
            mouse_move_rel_coords(&payload).unwrap_err(),
            "dx out of range"
        );
    }

    #[test]
    fn mouse_move_abs_coords_rejects_overflow() {
        let payload = serde_json::json!({ "x": overflow_i64(), "y": 0 });
        assert_eq!(
            mouse_move_abs_coords(&payload).unwrap_err(),
            "x out of range"
        );
    }

    #[test]
    fn mouse_move_rel_dispatch_does_not_cast_i64_to_i32() {
        let src = include_str!("dispatch.rs");
        let arm = src.split("\"mouse.moveRel\"").nth(1).expect("arm");
        let next_arm = arm.split("\"mouse.moveAbs\"").next().expect("slice");
        assert!(
            !next_arm.contains("as i32"),
            "mouse.moveRel must not use `as i32` on tablet JSON"
        );
    }

    #[test]
    fn mouse_scroll_dispatch_does_not_cast_i64_to_i32() {
        let src = include_str!("dispatch.rs");
        let arm = src.split("\"mouse.scroll\"").nth(1).expect("arm");
        let next_arm = arm.split("\"predict.query\"").next().expect("slice");
        assert!(
            !next_arm.contains("as i32"),
            "mouse.scroll must not use `as i32` on tablet JSON"
        );
    }

    #[test]
    fn dictation_start_dispatch_does_not_cast_u64_to_u32() {
        let src = include_str!("dispatch.rs");
        let arm = src.split("\"dictation.start\"").nth(1).expect("arm");
        let next_arm = arm.split("\"audio.chunk\"").next().expect("slice");
        assert!(
            !next_arm.contains("as u32"),
            "dictation.start must not use `as u32` on sampleRate"
        );
    }
}
