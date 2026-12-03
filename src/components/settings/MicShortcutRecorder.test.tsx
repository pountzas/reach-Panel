// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { getSurfaceColors } from "../../lib/colorProfiles";

vi.mock("../../hooks/useTranslation", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { MicShortcutRecorder } from "./MicShortcutRecorder";

const surface = getSurfaceColors("#e5e7eb");

describe("MicShortcutRecorder", () => {
  it("does not save on modifier-only keydown; saves on non-modifier keydown", () => {
    const onChange = vi.fn();
    render(
      <MicShortcutRecorder
        value={["ctrl", "h"]}
        onChange={onChange}
        surface={surface}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "pcMicCustomRecord" }));

    fireEvent.keyDown(window, {
      key: "Control",
      code: "ControlLeft",
      ctrlKey: true,
      bubbles: true,
    });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(window, {
      key: "h",
      code: "KeyH",
      ctrlKey: true,
      bubbles: true,
    });
    expect(onChange).toHaveBeenCalledWith(["ctrl", "h"]);
  });

  it("records AltGraph plus H as right alt without the synthetic ctrl", () => {
    const onChange = vi.fn();
    render(
      <MicShortcutRecorder
        value={["ctrl", "h"]}
        onChange={onChange}
        surface={surface}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "pcMicCustomRecord" }));

    fireEvent.keyDown(window, {
      key: "AltGraph",
      code: "AltRight",
      ctrlKey: true,
      altKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
      bubbles: true,
    });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(window, {
      key: "h",
      code: "KeyH",
      ctrlKey: true,
      altKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_STANDARD,
      bubbles: true,
    });
    expect(onChange).toHaveBeenCalledWith(["ralt", "h"]);
  });

  it("keeps Right Alt location when recording AltRight then KeyH", () => {
    const onChange = vi.fn();
    render(
      <MicShortcutRecorder
        value={["ctrl", "h"]}
        onChange={onChange}
        surface={surface}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "pcMicCustomRecord" }));

    fireEvent.keyDown(window, {
      key: "Alt",
      code: "AltRight",
      altKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
      bubbles: true,
    });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(window, {
      key: "h",
      code: "KeyH",
      altKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_STANDARD,
      bubbles: true,
    });
    expect(onChange).toHaveBeenCalledWith(["ralt", "h"]);
  });

  it("saves modifier-only combo on keyup when all modifiers released", () => {
    const onChange = vi.fn();
    render(
      <MicShortcutRecorder
        value={["ralt"]}
        onChange={onChange}
        surface={surface}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "pcMicCustomRecord" }));

    fireEvent.keyDown(window, {
      key: "Alt",
      code: "AltRight",
      altKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
      bubbles: true,
    });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyUp(window, {
      key: "Alt",
      code: "AltRight",
      altKey: false,
      bubbles: true,
    });
    expect(onChange).toHaveBeenCalledWith(["ralt"]);
  });

  function startRecording(onChange: (keys: string[]) => void) {
    render(
      <MicShortcutRecorder
        value={["ctrl", "h"]}
        onChange={onChange}
        surface={surface}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "pcMicCustomRecord" }));
  }

  it("drops a modifier released before the main key (Ctrl, Shift, release Shift, H)", () => {
    const onChange = vi.fn();
    startRecording(onChange);
    fireEvent.keyDown(window, {
      key: "Control",
      code: "ControlLeft",
      ctrlKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    fireEvent.keyDown(window, {
      key: "Shift",
      code: "ShiftLeft",
      ctrlKey: true,
      shiftKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    fireEvent.keyUp(window, {
      key: "Shift",
      code: "ShiftLeft",
      ctrlKey: true,
      shiftKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(window, {
      key: "h",
      code: "KeyH",
      ctrlKey: true,
      shiftKey: false,
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(["ctrl", "h"]);
  });

  it("keeps Right Alt when Shift is added before the main key", () => {
    const onChange = vi.fn();
    startRecording(onChange);
    fireEvent.keyDown(window, {
      key: "Alt",
      code: "AltRight",
      altKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
    });
    fireEvent.keyDown(window, {
      key: "Shift",
      code: "ShiftLeft",
      altKey: true,
      shiftKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    fireEvent.keyDown(window, {
      key: "H",
      code: "KeyH",
      altKey: true,
      shiftKey: true,
    });
    expect(onChange).toHaveBeenCalledWith(["shift", "ralt", "h"]);
  });

  it("keeps Right Alt in a modifier-only Right Alt + Shift shortcut", () => {
    const onChange = vi.fn();
    startRecording(onChange);
    fireEvent.keyDown(window, {
      key: "Alt",
      code: "AltRight",
      altKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
    });
    fireEvent.keyDown(window, {
      key: "Shift",
      code: "ShiftLeft",
      altKey: true,
      shiftKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    fireEvent.keyUp(window, {
      key: "Shift",
      code: "ShiftLeft",
      altKey: true,
      shiftKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyUp(window, {
      key: "Alt",
      code: "AltRight",
      altKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_RIGHT,
    });
    expect(onChange).toHaveBeenCalledWith(["shift", "ralt"]);
  });

  it("does not save a modifier-only shortcut after an unsupported main key (Ctrl+Insert)", () => {
    const onChange = vi.fn();
    startRecording(onChange);
    fireEvent.keyDown(window, {
      key: "Control",
      code: "ControlLeft",
      ctrlKey: true,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    fireEvent.keyDown(window, {
      key: "Insert",
      code: "Insert",
      ctrlKey: true,
    });
    fireEvent.keyUp(window, {
      key: "Control",
      code: "ControlLeft",
      ctrlKey: false,
      location: KeyboardEvent.DOM_KEY_LOCATION_LEFT,
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "pcMicCustomRecording" }),
    ).toBeTruthy();
  });
});
