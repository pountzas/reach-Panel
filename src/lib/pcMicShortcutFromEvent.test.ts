// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { pcMicShortcutFromKeyboardEvent } from "./pcMicShortcutFromEvent";

describe("pcMicShortcutFromKeyboardEvent", () => {
  it("captures right alt as ralt token", () => {
    const combo = pcMicShortcutFromKeyboardEvent({
      key: "Alt",
      ctrlKey: false,
      shiftKey: false,
      altKey: true,
      metaKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
    } as KeyboardEvent);
    expect(combo).toEqual(["ralt"]);
  });

  it("captures win+h style combos", () => {
    const combo = pcMicShortcutFromKeyboardEvent({
      key: "h",
      code: "KeyH",
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      metaKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_STANDARD,
    } as KeyboardEvent);
    expect(combo).toEqual(["win", "h"]);
  });

  it("uses event.code for the main key (Greek layout shifted symbol)", () => {
    const combo = pcMicShortcutFromKeyboardEvent({
      key: ";",
      code: "KeyQ",
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_STANDARD,
    } as KeyboardEvent);
    expect(combo).toEqual(["q"]);
  });

  it("saves the produced letter, not the physical QWERTY position", () => {
    const combo = pcMicShortcutFromKeyboardEvent({
      key: "a",
      code: "KeyQ",
      ctrlKey: true,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_STANDARD,
    } as KeyboardEvent);
    expect(combo).toEqual(["ctrl", "a"]);
  });

  it("keeps left alt when the other key is right shift", () => {
    const combo = pcMicShortcutFromKeyboardEvent({
      key: "Shift",
      code: "ShiftRight",
      ctrlKey: false,
      shiftKey: true,
      altKey: true,
      metaKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
    } as KeyboardEvent);
    expect(combo).toEqual(["shift", "alt"]);
  });

  it("records right alt only from the right alt key itself", () => {
    const combo = pcMicShortcutFromKeyboardEvent({
      key: "Alt",
      code: "AltRight",
      ctrlKey: false,
      shiftKey: true,
      altKey: true,
      metaKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
    } as KeyboardEvent);
    expect(combo).toEqual(["shift", "ralt"]);
  });

  it("returns no tokens for an unsupported main key so modifiers are not saved alone", () => {
    const combo = pcMicShortcutFromKeyboardEvent({
      key: "Insert",
      code: "Insert",
      ctrlKey: true,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_STANDARD,
    } as KeyboardEvent);
    expect(combo).toEqual([]);
  });
});
