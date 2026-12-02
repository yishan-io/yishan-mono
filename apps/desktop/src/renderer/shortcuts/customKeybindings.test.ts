import { describe, expect, it } from "vitest";
import { detectShortcutConflicts, findShortcutsUsingHotkey } from "./customKeybindings";
import type { ShortcutDefinition } from "./types";

function shortcut(id: string, keys: string[]): ShortcutDefinition {
  return { id, descriptionKey: id, scope: "workspace", keys, run: () => true };
}

const DEFINITIONS = [
  shortcut("open-search", ["Mod+P"]),
  shortcut("open-palette", ["Meta+P"]),
  shortcut("delete", ["Mod+Backspace", "Mod+Delete"]),
];

describe("detectShortcutConflicts", () => {
  it("finds hotkeys bound to more than one shortcut, comparing canonical forms", () => {
    expect(detectShortcutConflicts(DEFINITIONS, "mac")).toEqual([
      { hotkey: "Mod+P", shortcutIds: ["open-search", "open-palette"] },
    ]);
  });

  it("resolves Mod per platform", () => {
    expect(detectShortcutConflicts(DEFINITIONS, "windows")).toEqual([]);
  });
});

describe("findShortcutsUsingHotkey", () => {
  it("lists the other shortcuts bound to a hotkey", () => {
    expect(findShortcutsUsingHotkey("Shift+Meta+P", DEFINITIONS, "mac", "open-search")).toEqual([]);
    expect(findShortcutsUsingHotkey("Meta+P", DEFINITIONS, "mac", "open-search")).toEqual(["open-palette"]);
    expect(findShortcutsUsingHotkey("Mod+Delete", DEFINITIONS, "mac", "other")).toEqual(["delete"]);
  });
});
