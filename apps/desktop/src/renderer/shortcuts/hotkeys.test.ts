import { describe, expect, it } from "vitest";
import { formatShortcutKeys, hotkeyFromKeyPress, normalizeShortcutHotkey, toHotkeyPlatform } from "./hotkeys";

function keyPress(
  key: string,
  code: string,
  modifiers: Partial<Record<"ctrl" | "meta" | "shift" | "alt", boolean>> = {},
) {
  return {
    key,
    code,
    ctrlKey: Boolean(modifiers.ctrl),
    metaKey: Boolean(modifiers.meta),
    shiftKey: Boolean(modifiers.shift),
    altKey: Boolean(modifiers.alt),
  };
}

describe("toHotkeyPlatform", () => {
  it("maps Electron platforms", () => {
    expect(toHotkeyPlatform("darwin")).toBe("mac");
    expect(toHotkeyPlatform("win32")).toBe("windows");
    expect(toHotkeyPlatform("linux")).toBe("linux");
  });
});

describe("hotkeyFromKeyPress", () => {
  it("records the canonical hotkey, with Mod for the platform modifier", () => {
    expect(hotkeyFromKeyPress(keyPress("P", "KeyP", { meta: true, shift: true }), "mac")).toBe("Mod+Shift+P");
    expect(hotkeyFromKeyPress(keyPress("p", "KeyP", { ctrl: true, shift: true }), "windows")).toBe("Mod+Shift+P");
    expect(hotkeyFromKeyPress(keyPress("k", "KeyK", { ctrl: true, meta: true }), "mac")).toBe("Control+Meta+K");
    expect(hotkeyFromKeyPress(keyPress("Escape", "Escape"), "mac")).toBe("Escape");
  });

  it("reads letters from the physical key, so Option combos on macOS stay readable", () => {
    expect(hotkeyFromKeyPress(keyPress("π", "KeyP", { alt: true }), "mac")).toBe("Alt+P");
  });

  it("records nothing while only a modifier is held", () => {
    expect(hotkeyFromKeyPress(keyPress("Meta", "MetaLeft", { meta: true }), "mac")).toBeUndefined();
  });
});

describe("normalizeShortcutHotkey", () => {
  it("rejects empty and invalid hotkeys", () => {
    expect(normalizeShortcutHotkey("", "mac")).toBeUndefined();
    expect(normalizeShortcutHotkey("ctrl+b,command+b", "mac")).toBeUndefined();
  });
});

describe("formatShortcutKeys", () => {
  it("formats one label per key", () => {
    expect(formatShortcutKeys(["Mod+Shift+B"], "mac")).toEqual(["⇧", "⌘", "B"]);
    expect(formatShortcutKeys(["Mod+Shift+B"], "windows")).toEqual(["Ctrl", "Shift", "B"]);
  });

  it("collapses hotkeys that differ only in the last key", () => {
    const digits = ["Mod+1", "Mod+2", "Mod+3", "Mod+4", "Mod+5", "Mod+6", "Mod+7", "Mod+8", "Mod+9"];
    expect(formatShortcutKeys(digits, "mac")).toEqual(["⌘", "1-9"]);
    expect(formatShortcutKeys(["Mod+Backspace", "Mod+Delete"], "mac")).toEqual(["⌘", "⌫/⌦"]);
  });
});
