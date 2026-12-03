import type { StateCreator } from "zustand";
import type { AppStore, FocusModeSlice } from "../types";
import { storeFlags } from "../storeFlags";
import {
  beginFocusContentAnimWait,
  syncFocusModeWindowLayout,
  refreshFocusModeStateHelper,
  syncWindowLayoutFromSettings,
} from "../storeShared";
import { invoke } from "@tauri-apps/api/core";
import { logError } from "../../lib/log";
import { MOTION, prefersReducedMotion } from "../../lib/motion";
import { MODE_MENU_WIDTH, modeMenuHeight } from "../../lib/focusMode";
import { APP_MODE_OPTIONS } from "../../lib/appModeLayout";

export const createFocusModeSlice: StateCreator<
  AppStore,
  [],
  [],
  FocusModeSlice
> = (set, get) => ({
  focusModeActive: false,
  focusModeKeyboardVisible: false,
  focusContentAnim: "idle",
  focusModeManualExpand: false,
  focusModeSuppressAutoShow: false,
  modeMenuOpen: false,
  openModeMenu: async () => {
    if (get().isAnimatingWindow || get().modeMenuOpen) {
      return;
    }
    if (get().focusModeHiddenTipVisible) {
      try {
        await get().dismissFocusModeHiddenTip({ persist: false });
      } catch (error: unknown) {
        // The tip is already hidden; still open the menu the user asked for.
        logError("focusMode", "tip dismiss before menu failed", { error });
      }
    }
    set({ modeMenuOpen: true });
    const pending = invoke("cmd_expand_window_for_mode_menu", {
      menuWidth: MODE_MENU_WIDTH,
      menuHeight: modeMenuHeight(2 + APP_MODE_OPTIONS.length, 2),
    }).then(
      () => undefined,
      (error: unknown) => {
        logError("focusMode", "cmd_expand_window_for_mode_menu failed", {
          error,
        });
        set({ modeMenuOpen: false });
      },
    );
    storeFlags.modeMenuExpandPending = pending;
    try {
      await pending;
    } finally {
      if (storeFlags.modeMenuExpandPending === pending)
        storeFlags.modeMenuExpandPending = null;
    }
  },
  closeModeMenu: async () => {
    if (!get().modeMenuOpen) {
      return;
    }
    set({ modeMenuOpen: false });
    // Let an in-flight expand finish first so the collapsed restore always lands last.
    if (storeFlags.modeMenuExpandPending)
      await storeFlags.modeMenuExpandPending;
    if (!prefersReducedMotion()) {
      await new Promise<void>((r) => {
        setTimeout(r, MOTION.fast);
      });
    }
    if (get().modeMenuOpen) {
      return;
    }
    if (get().focusModeActive) {
      await syncFocusModeWindowLayout(get, set, false);
    } else {
      await syncWindowLayoutFromSettings(
        get().settings,
        false,
        get().musicTeachingEnabled,
      );
    }
  },
  refreshFocusModeState: async (options) => {
    await refreshFocusModeStateHelper(get, set, options);
  },
  expandFocusModeKeyboard: async () => {
    get().clearFocusModeHiddenTipArming();
    if (!get().focusModeActive || get().isAnimatingWindow) {
      return;
    }
    if (get().focusModeKeyboardVisible && get().focusModeManualExpand) {
      return;
    }
    // Same turn as visible=true so the shell never paints FAB unmount / keyboard flash.
    set({
      modeMenuOpen: false,
      focusModeKeyboardVisible: true,
      focusModeManualExpand: true,
      focusModeSuppressAutoShow: false,
      isAnimatingWindow: true,
    });
    await syncFocusModeWindowLayout(get, set, true, { continueHeld: true });
  },
  collapseFocusModeKeyboard: async () => {
    get().clearFocusModeHiddenTipArming();
    if (!get().focusModeActive || get().isAnimatingWindow) {
      return;
    }
    if (!get().focusModeKeyboardVisible) {
      return;
    }
    const animateContent = !prefersReducedMotion();
    if (animateContent) {
      void beginFocusContentAnimWait();
    }
    // Same turn: hide + exit + animating so FAB does not flash on the full strip.
    set({
      focusModeKeyboardVisible: false,
      focusModeManualExpand: false,
      focusModeSuppressAutoShow: true,
      isAnimatingWindow: true,
      focusContentAnim: animateContent ? "exit" : "idle",
    });
    await syncFocusModeWindowLayout(get, set, true, { continueHeld: true });
  },
});
