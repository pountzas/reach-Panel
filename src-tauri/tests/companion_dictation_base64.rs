//! Contract for tablet PCM chunks encoded on the companion WebSocket (base64 decode).

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};

fn decode_audio_chunk_b64(data_b64: &str) -> Result<Vec<u8>, String> {
    B64.decode(data_b64.trim())
        .map_err(|e| format!("Invalid audio base64: {e}"))
}

#[test]
fn companion_audio_base64_round_trip_trim_and_padding() {
    let raw: &[u8] = &[0x01, 0x02, 0xfe];
    let encoded = B64.encode(raw);
    assert_eq!(
        decode_audio_chunk_b64(&format!("  {encoded}  ")).expect("decode"),
        raw
    );
}

#[test]
fn companion_audio_base64_rejects_garbage() {
    assert!(decode_audio_chunk_b64("!!!").is_err());
}
