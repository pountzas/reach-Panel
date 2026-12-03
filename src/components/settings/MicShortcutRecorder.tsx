import { useCallback, useEffect, useRef, useState } from "react";
import type { SurfaceColors } from "../../lib/colorProfiles";
import {
  DEFAULT_PC_MIC_CUSTOM_KEYS,
  formatPcMicCombo,
} from "../../lib/pcMicSend";
import { pcMicShortcutFromKeyboardEvent } from "../../lib/pcMicShortcutFromEvent";
import { useTranslation } from "../../hooks/useTranslation";

type MicShortcutRecorderProps = {
  value: string[];
  onChange: (keys: string[]) => void;
  surface: SurfaceColors;
};

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "OS"]);
const MODIFIER_TOKENS = new Set(["ctrl", "shift", "alt", "ralt", "win"]);

function isRightAltEvent(event: KeyboardEvent): boolean {
  if (event.key === "AltGraph") return true;
  return (
    event.key === "Alt" &&
    (event.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT ||
      event.code === "AltRight")
  );
}

/** AltGr sets ctrlKey+altKey. While Right Alt is held, keep only ralt. */
function withoutSyntheticAltGrCtrl(
  combo: string[],
  rightAltHeld: boolean,
): string[] {
  if (!rightAltHeld) return combo;
  const stripped = combo
    .filter((token) => token !== "ctrl")
    .map((token) => (token === "alt" ? "ralt" : token));
  return [...new Set(stripped)];
}

export function MicShortcutRecorder({
  value,
  onChange,
  surface,
}: MicShortcutRecorderProps) {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);
  const pendingModifierComboRef = useRef<string[]>([]);
  // Later events only carry altKey, so remember that the held Alt is the right one.
  const rightAltHeldRef = useRef(false);
  const keys = value.length > 0 ? value : [...DEFAULT_PC_MIC_CUSTOM_KEYS];

  const stopRecording = useCallback(() => {
    pendingModifierComboRef.current = [];
    rightAltHeldRef.current = false;
    setRecording(false);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (isRightAltEvent(event)) rightAltHeldRef.current = true;
      // Use this event's own modifier flags so released modifiers drop out.
      const combo = withoutSyntheticAltGrCtrl(
        pcMicShortcutFromKeyboardEvent(event).map((token) =>
          token === "alt" && rightAltHeldRef.current ? "ralt" : token,
        ),
        rightAltHeldRef.current,
      );
      if (combo.length === 0) {
        // Unsupported main key: forget held modifiers so their keyup cannot save.
        pendingModifierComboRef.current = [];
        return;
      }
      if (MODIFIER_KEYS.has(event.key)) {
        pendingModifierComboRef.current = combo;
        return;
      }
      const mainKey = combo[combo.length - 1];
      if (!mainKey || MODIFIER_TOKENS.has(mainKey)) return;
      onChange(combo);
      pendingModifierComboRef.current = [];
      rightAltHeldRef.current = false;
      setRecording(false);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (isRightAltEvent(event)) rightAltHeldRef.current = false;
      if (pendingModifierComboRef.current.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const modsStillHeld =
        event.ctrlKey || event.shiftKey || event.altKey || event.metaKey;
      if (!modsStillHeld) {
        onChange(pendingModifierComboRef.current);
        pendingModifierComboRef.current = [];
        rightAltHeldRef.current = false;
        setRecording(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [recording, onChange]);

  return (
    <div className="mt-2">
      <p className="text-sm" style={{ color: surface.panelText }}>
        {t("pcMicCustomShortcut")}: {formatPcMicCombo(keys)}
      </p>
      <button
        type="button"
        className="mt-2 rounded-lg border px-3 py-2 text-sm"
        style={{
          backgroundColor: surface.panelButtonBg,
          borderColor: recording ? "#2563eb" : surface.panelBorder,
          color: surface.panelText,
        }}
        onClick={() => {
          if (recording) {
            stopRecording();
          } else {
            pendingModifierComboRef.current = [];
            rightAltHeldRef.current = false;
            setRecording(true);
          }
        }}>
        {recording ? t("pcMicCustomRecording") : t("pcMicCustomRecord")}
      </button>
    </div>
  );
}
