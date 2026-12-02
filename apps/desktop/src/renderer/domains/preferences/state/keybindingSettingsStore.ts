import type { Hotkey } from "@tanstack/react-hotkeys";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const KEYBINDING_SETTINGS_STORE_STORAGE_KEY = "yishan-keybinding-settings-store";

/** The user's hotkeys that differ from the defaults, by shortcut id; `null` means unbound. */
export type CustomHotkeyMap = Partial<Record<string, Hotkey | null>>;

type KeybindingSettingsStoreState = {
  customHotkeys: CustomHotkeyMap;
  setCustomHotkeys: (customHotkeys: CustomHotkeyMap) => void;
};

/** Keeps the saved entries that are a hotkey string or `null`; the hotkeys library checks the rest. */
function readCustomHotkeys(input: unknown): CustomHotkeyMap {
  if (!input || typeof input !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(input).filter(([, hotkey]) => hotkey === null || (typeof hotkey === "string" && hotkey.trim())),
  );
}

/**
 * The user's custom hotkeys, saved in localStorage. The app's `HotkeysProvider` reads them and
 * writes every change the settings page makes back here.
 */
export const keybindingSettingsStore = create<KeybindingSettingsStoreState>()(
  persist(
    (set) => ({
      customHotkeys: {},
      setCustomHotkeys: (customHotkeys) => set({ customHotkeys }),
    }),
    {
      name: KEYBINDING_SETTINGS_STORE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ customHotkeys: state.customHotkeys }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        customHotkeys: readCustomHotkeys((persistedState as { customHotkeys?: unknown } | undefined)?.customHotkeys),
      }),
    },
  ),
);
