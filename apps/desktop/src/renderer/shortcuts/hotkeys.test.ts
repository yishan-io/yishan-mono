import { describe, expect, it } from "vitest";
import { formatHotkeyKeys, formatHotkeyLabel, toHotkeyPlatform } from "./hotkeys";

describe("toHotkeyPlatform", () => {
  it("maps Electron platforms", () => {
    expect(toHotkeyPlatform("darwin")).toBe("mac");
    expect(toHotkeyPlatform("win32")).toBe("windows");
    expect(toHotkeyPlatform("linux")).toBe("linux");
  });
});

describe("formatHotkeyKeys", () => {
  it("formats one label per key", () => {
    expect(formatHotkeyKeys("Mod+Shift+B", "mac")).toEqual(["⇧", "⌘", "B"]);
    expect(formatHotkeyKeys("Mod+Shift+B", "windows")).toEqual(["Ctrl", "Shift", "B"]);
  });
});

describe("formatHotkeyLabel", () => {
  it("joins the keys the way the platform writes shortcuts", () => {
    expect(formatHotkeyLabel("Mod+Shift+B", "mac")).toBe("⇧⌘B");
    expect(formatHotkeyLabel("Mod+Shift+B", "linux")).toBe("Ctrl+Shift+B");
    expect(formatHotkeyLabel("Control+Meta+K", "mac")).toBe("⌃⌘K");
  });
});
