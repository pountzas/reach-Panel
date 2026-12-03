// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/types";

const mockState = vi.hoisted(() => ({
  calls: [] as { cmd: string; args?: Record<string, unknown> }[],
  dismissed: false,
  inputFocusHandler: null as
    ((event: { payload: { focused: boolean } }) => void) | null,
  holdExpand: false,
  releaseExpand: null as (() => void) | null,
  applyLayoutError: null as Error | null,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((cmd: string, args?: Record<string, unknown>) => {
    mockState.calls.push({ cmd, args });
    if (cmd === "cmd_get_focus_mode_hidden_tip_dismissed") {
      return Promise.resolve(mockState.dismissed);
    }
    if (cmd === "cmd_set_focus_mode_hidden_tip_dismissed") {
      mockState.dismissed = Boolean(args?.dismissed);
      return Promise.resolve(undefined);
    }
    if (cmd === "cmd_get_input_focused") return Promise.resolve(false);
    if (cmd === "cmd_expand_window_for_mode_menu" && mockState.holdExpand) {
      return new Promise<void>((resolve) => {
        mockState.releaseExpand = () => {
          mockState.calls.push({ cmd: "expand-resolved" });
          resolve();
        };
      });
    }
    if (cmd === "cmd_apply_window_layout" && mockState.applyLayoutError) {
      return Promise.reject(mockState.applyLayoutError);
    }
    return Promise.resolve(undefined);
  }),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((event: string, handler: (event: unknown) => void) => {
    if (event === "input-focus-changed") {
      mockState.inputFocusHandler = handler;
    }
    return Promise.resolve(() => {});
  }),
  emit: vi.fn(() => Promise.resolve()),
}));

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: {
    getCurrent: () => ({ label: "main" }),
  },
}));

vi.mock("@tauri-apps/plugin-updater", () => ({
  check: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { notifyFocusContentAnimDone, useAppStore } from "./appStore";
import { storeFlags } from "./storeFlags";
import { syncFocusModeWindowLayout } from "./storeShared";

function callIndex(cmd: string): number {
  return mockState.calls.findIndex((c) => c.cmd === cmd);
}

describe("focus mode hidden tip", () => {
  beforeEach(() => {
    mockState.calls.length = 0;
    mockState.dismissed = false;
    mockState.holdExpand = false;
    mockState.releaseExpand = null;
    mockState.applyLayoutError = null;
    storeFlags.focusLayoutSyncInFlight = false;
    storeFlags.pendingFocusLayoutSync = null;
    storeFlags.focusModeHiddenTipExpandPending = null;
    if (storeFlags.focusModeHiddenTipAutoHideTimer !== null) {
      window.clearTimeout(storeFlags.focusModeHiddenTipAutoHideTimer);
      storeFlags.focusModeHiddenTipAutoHideTimer = null;
    }
    vi.mocked(invoke).mockClear();
    useAppStore.setState({
      settings: { ...DEFAULT_SETTINGS, micMode: false },
      focusModeActive: true,
      focusModeKeyboardVisible: false,
      focusModeManualExpand: false,
      focusContentAnim: "idle",
      isAnimatingWindow: false,
      modeMenuOpen: false,
      showSettings: false,
      focusModeHiddenTipDismissed: false,
      focusModeHiddenTipVisible: false,
      focusModeHiddenTipArmed: false,
    });
  });

  it("arms the tip after focus-lost collapse when the keyboard was visible", async () => {
    await vi.waitFor(() => {
      expect(mockState.inputFocusHandler).toBeTruthy();
    });
    useAppStore.setState({ focusModeKeyboardVisible: true });
    const handler = mockState.inputFocusHandler;
    if (handler == null) throw new Error("expected input-focus handler");
    handler({ payload: { focused: false } });
    await vi.waitFor(() => {
      expect(useAppStore.getState().focusModeHiddenTipArmed).toBe(true);
    });
    notifyFocusContentAnimDone();
  });

  it("does not arm the tip after manual collapseFocusModeKeyboard", async () => {
    useAppStore.setState({ focusModeKeyboardVisible: true });
    await useAppStore.getState().collapseFocusModeKeyboard();
    expect(useAppStore.getState().focusModeHiddenTipArmed).toBe(false);
    notifyFocusContentAnimDone();
  });

  it("clears armed tip when focus returns before settle, then manual collapse", async () => {
    await vi.waitFor(() => {
      expect(mockState.inputFocusHandler).toBeTruthy();
    });
    useAppStore.setState({ focusModeKeyboardVisible: true });
    const handler = mockState.inputFocusHandler;
    if (handler == null) throw new Error("expected input-focus handler");
    handler({ payload: { focused: false } });
    await vi.waitFor(() => {
      expect(useAppStore.getState().focusModeHiddenTipArmed).toBe(true);
    });
    handler({ payload: { focused: true } });
    expect(useAppStore.getState().focusModeHiddenTipArmed).toBe(false);
    useAppStore.setState({ focusModeKeyboardVisible: true });
    await useAppStore.getState().collapseFocusModeKeyboard();
    await useAppStore.getState().presentFocusModeHiddenTip();
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(false);
    notifyFocusContentAnimDone();
  });

  it("does not arm the tip in Mic mode", async () => {
    await vi.waitFor(() => {
      expect(mockState.inputFocusHandler).toBeTruthy();
    });
    useAppStore.setState({
      focusModeKeyboardVisible: true,
      settings: { ...DEFAULT_SETTINGS, micMode: true },
    });
    const handler = mockState.inputFocusHandler;
    if (handler == null) throw new Error("expected input-focus handler");
    handler({ payload: { focused: false } });
    expect(useAppStore.getState().focusModeHiddenTipArmed).toBe(false);
  });

  it("keeps armed while animating so FocusModeShell can retry after settle", async () => {
    useAppStore.setState({
      focusModeHiddenTipArmed: true,
      focusModeKeyboardVisible: false,
      isAnimatingWindow: true,
    });
    await useAppStore.getState().presentFocusModeHiddenTip();
    expect(useAppStore.getState().focusModeHiddenTipArmed).toBe(true);
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(false);
  });

  it("does not hide a tip that is already visible when present is called again", async () => {
    useAppStore.setState({
      focusModeHiddenTipArmed: false,
      focusModeHiddenTipVisible: true,
    });
    await useAppStore.getState().presentFocusModeHiddenTip();
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(true);
  });

  it("presents the tip once settled and expands the window overlay", async () => {
    useAppStore.setState({
      focusModeHiddenTipArmed: true,
      focusModeKeyboardVisible: false,
      isAnimatingWindow: false,
    });
    await useAppStore.getState().presentFocusModeHiddenTip();
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(true);
    expect(
      mockState.calls.some((c) => c.cmd === "cmd_expand_window_for_mode_menu"),
    ).toBe(true);
  });

  it("does not present when install-level dismissed flag is set", async () => {
    useAppStore.setState({
      focusModeHiddenTipArmed: true,
      focusModeHiddenTipDismissed: true,
    });
    await useAppStore.getState().presentFocusModeHiddenTip();
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(false);
  });

  it("does not present while Settings is open", async () => {
    useAppStore.setState({
      focusModeHiddenTipArmed: true,
      showSettings: true,
    });
    await useAppStore.getState().presentFocusModeHiddenTip();
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(false);
  });

  it("dismiss with persist writes install prefs and restores collapsed layout", async () => {
    useAppStore.setState({ focusModeHiddenTipVisible: true });
    await useAppStore.getState().dismissFocusModeHiddenTip({ persist: true });
    expect(
      mockState.calls.some(
        (c) =>
          c.cmd === "cmd_set_focus_mode_hidden_tip_dismissed" &&
          c.args?.dismissed === true,
      ),
    ).toBe(true);
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(false);
    expect(useAppStore.getState().focusModeHiddenTipDismissed).toBe(true);
  });

  it("hiding for mode menu does not persist dismissed", async () => {
    useAppStore.setState({ focusModeHiddenTipVisible: true });
    await useAppStore.getState().dismissFocusModeHiddenTip({ persist: false });
    expect(
      mockState.calls.some(
        (c) => c.cmd === "cmd_set_focus_mode_hidden_tip_dismissed",
      ),
    ).toBe(false);
    expect(useAppStore.getState().focusModeHiddenTipDismissed).toBe(false);
  });

  it("does not arm auto-hide or keep the overlay size when the tip is cancelled mid-expand", async () => {
    mockState.holdExpand = true;
    useAppStore.setState({ focusModeHiddenTipArmed: true });
    const presenting = useAppStore.getState().presentFocusModeHiddenTip();
    await vi.waitFor(() => {
      expect(mockState.releaseExpand).toBeTruthy();
    });
    useAppStore.getState().clearFocusModeHiddenTipArming();
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(false);
    mockState.releaseExpand?.();
    await presenting;
    expect(storeFlags.focusModeHiddenTipAutoHideTimer).toBeNull();
    await vi.waitFor(() => {
      expect(useAppStore.getState().isAnimatingWindow).toBe(false);
    });
    const resolvedAt = callIndex("expand-resolved");
    const restoredAt = mockState.calls.findIndex(
      (c, i) => i > resolvedAt && c.cmd === "cmd_apply_window_layout",
    );
    expect(resolvedAt).toBeGreaterThanOrEqual(0);
    expect(restoredAt).toBeGreaterThan(resolvedAt);
  });

  it("waits for a pending tip expand before applying the keyboard layout", async () => {
    mockState.holdExpand = true;
    useAppStore.setState({ focusModeHiddenTipArmed: true });
    const presenting = useAppStore.getState().presentFocusModeHiddenTip();
    await vi.waitFor(() => {
      expect(mockState.releaseExpand).toBeTruthy();
    });
    const expanding = useAppStore.getState().expandFocusModeKeyboard();
    await new Promise<void>((r) => window.setTimeout(r, 100));
    expect(callIndex("cmd_apply_window_layout")).toBe(-1);
    mockState.releaseExpand?.();
    await presenting;
    notifyFocusContentAnimDone();
    await expanding;
    await vi.waitFor(() => {
      expect(useAppStore.getState().isAnimatingWindow).toBe(false);
    });
    const resolvedAt = callIndex("expand-resolved");
    const applyAt = callIndex("cmd_apply_window_layout");
    expect(applyAt).toBeGreaterThan(resolvedAt);
    const applies = mockState.calls.filter(
      (c) => c.cmd === "cmd_apply_window_layout",
    );
    expect(applies.length).toBeGreaterThan(0);
    const lastApply = applies[applies.length - 1];
    expect(lastApply.args?.focusKeyboardVisible).toBe(true);
    expect(storeFlags.focusModeHiddenTipAutoHideTimer).toBeNull();
  });

  it("does not apply focus bounds after focus mode turns off during the tip wait", async () => {
    let releaseTip: () => void = () => {};
    storeFlags.focusModeHiddenTipExpandPending = new Promise<void>(
      (resolve) => {
        releaseTip = resolve;
      },
    );
    const sync = syncFocusModeWindowLayout(
      useAppStore.getState,
      useAppStore.setState,
      false,
    );
    useAppStore.setState({ focusModeActive: false });
    releaseTip();
    await sync;
    expect(
      mockState.calls.some((call) => call.cmd === "cmd_apply_window_layout"),
    ).toBe(false);
  });

  it("still opens the mode menu when restoring layout after the tip fails", async () => {
    mockState.applyLayoutError = new Error("layout failed");
    useAppStore.setState({ focusModeHiddenTipVisible: true });
    await expect(
      useAppStore.getState().openModeMenu(),
    ).resolves.toBeUndefined();
    expect(useAppStore.getState().modeMenuOpen).toBe(true);
    expect(useAppStore.getState().focusModeHiddenTipVisible).toBe(false);
    expect(callIndex("cmd_expand_window_for_mode_menu")).toBeGreaterThan(
      callIndex("cmd_apply_window_layout"),
    );
  });
});
