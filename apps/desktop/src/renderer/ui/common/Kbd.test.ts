import { describe, expect, it } from "vitest";
import { splitShortcutKeys } from "./Kbd";

describe("splitShortcutKeys", () => {
  it("splits a macOS label into its symbols", () => {
    expect(splitShortcutKeys("⇧⌘A")).toEqual(["⇧", "⌘", "A"]);
    expect(splitShortcutKeys("⌘↵")).toEqual(["⌘", "↵"]);
    expect(splitShortcutKeys("⌘,")).toEqual(["⌘", ","]);
    expect(splitShortcutKeys("⌘F12")).toEqual(["⌘", "F12"]);
    expect(splitShortcutKeys("⌥Esc")).toEqual(["⌥", "Esc"]);
  });

  it("splits a Windows or Linux label at its plus signs, keeping a plus key", () => {
    expect(splitShortcutKeys("Ctrl+Shift+A")).toEqual(["Ctrl", "Shift", "A"]);
    expect(splitShortcutKeys("Ctrl+↵")).toEqual(["Ctrl", "↵"]);
    expect(splitShortcutKeys("Ctrl++")).toEqual(["Ctrl", "+"]);
  });
});
