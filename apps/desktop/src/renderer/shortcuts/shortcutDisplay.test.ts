// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { getShortcutDisplayLabelById } from "./shortcutDisplay";

describe("getShortcutDisplayLabelById", () => {
  it("returns platform-specific labels", () => {
    expect(getShortcutDisplayLabelById("toggle-left-pane", "darwin")).toBe("⌘B");
    expect(getShortcutDisplayLabelById("open-browser", "darwin")).toBe("⇧⌘B");
    expect(getShortcutDisplayLabelById("open-browser", "win32")).toBe("Ctrl+Shift+B");
  });

  it("returns null when shortcut id is unknown", () => {
    expect(getShortcutDisplayLabelById("missing-shortcut", "darwin")).toBeNull();
  });
});
