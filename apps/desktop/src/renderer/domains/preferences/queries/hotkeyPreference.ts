import type { Hotkey } from "@tanstack/react-hotkeys";
import { type Preference, toFields } from "../preference";

/** The user's hotkeys that differ from the defaults, by shortcut id; `null` means unbound. */
type CustomHotkeys = Partial<Record<string, Hotkey | null>>;

export const hotkeyPreference: Preference<{ custom: CustomHotkeys }> = {
  key: "hotkey.settings",
  // Keeps hotkey strings and `null`; the hotkeys library checks the rest.
  parse: (stored) => ({
    custom: Object.fromEntries(
      Object.entries(toFields(toFields(stored).custom)).filter(
        (entry): entry is [string, Hotkey | null] =>
          entry[1] === null || (typeof entry[1] === "string" && entry[1].trim() !== ""),
      ),
    ),
  }),
};
