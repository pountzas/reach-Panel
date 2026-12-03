import { physicalKeyFromKeyboardCode } from "./layoutKeyTranslation";

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "OS"]);

const CODE_TO_TOKEN: Record<string, string> = {
  Space: "space",
  Enter: "enter",
  Escape: "escape",
  Backspace: "backspace",
  Tab: "tab",
  Delete: "delete",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  CapsLock: "capslock",
};

function tokenFromCode(code: string, key: string): string | null {
  const mapped = CODE_TO_TOKEN[code];
  if (mapped) return mapped;
  // Letter and digit VKs follow the character the layout produced, so AZERTY
  // Ctrl+A is saved as "a" rather than the QWERTY physical position "q".
  if (/^Key[A-Z]$/.test(code) || /^Digit[0-9]$/.test(code)) {
    const produced = key.toLowerCase();
    if (/^[a-z0-9]$/.test(produced)) return produced;
  }
  const physical = physicalKeyFromKeyboardCode(code);
  if (physical) return physical;
  if (/^F\d{1,2}$/i.test(code)) return code.toLowerCase();
  return null;
}

/** Map a keyboard capture event to the host combo token list (Win+H style). */
export function pcMicShortcutFromKeyboardEvent(event: KeyboardEvent): string[] {
  const mods: string[] = [];
  if (event.ctrlKey) mods.push("ctrl");
  if (event.shiftKey) mods.push("shift");
  if (event.altKey) {
    const rightAltThisKey =
      (event.key === "Alt" || event.key === "AltGraph") &&
      event.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT;
    mods.push(rightAltThisKey ? "ralt" : "alt");
  }
  if (event.metaKey) mods.push("win");
  if (MODIFIER_KEYS.has(event.key)) {
    return mods;
  }
  const key = tokenFromCode(event.code, event.key);
  // Unsupported main key: no shortcut, never a truncated modifier-only one.
  if (!key) return [];
  return [...mods, key];
}
