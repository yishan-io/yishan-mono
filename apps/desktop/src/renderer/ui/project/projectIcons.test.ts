import { LuFolder } from "react-icons/lu";
import { describe, expect, it } from "vitest";
import { PROJECT_ICON_GROUPS } from "./projectIconPresets";
import { PROJECT_ICON_OPTIONS, PROJECT_ICON_OPTION_GROUPS, findProjectIconOption } from "./projectIcons";

// Ids stored on projects before the picker grew sections; renaming one would lose a saved icon.
const STORED_IDS = [
  "folder",
  "code",
  "terminal",
  "rocket",
  "globe",
  "book",
  "bot",
  "layer",
  "settings",
  "briefcase",
  "alarm",
  "anchor",
  "aperture",
  "archive",
  "atom",
  "award",
  "badge",
  "bell",
  "bug",
  "bulb",
  "bus",
  "calendar",
  "camera",
  "cloud",
  "heart",
  "home",
  "image",
  "key",
  "lock",
  "map",
  "moon",
  "shield",
  "bag",
  "star",
  "sun",
  "user",
  "wrench",
];

describe("project icons", () => {
  it("keeps every stored icon id", () => {
    for (const id of STORED_IDS) expect(findProjectIconOption(id)?.id).toBe(id);
  });

  it("draws a glyph of its own for every id but the folder", () => {
    for (const option of PROJECT_ICON_OPTIONS) {
      expect(option.Icon === LuFolder).toBe(option.id === "folder");
    }
  });

  it("offers the icons in sections, each id once", () => {
    expect(PROJECT_ICON_OPTION_GROUPS.map((group) => group.length)).toEqual(
      PROJECT_ICON_GROUPS.map((group) => group.length),
    );
    expect(new Set(PROJECT_ICON_OPTIONS.map((option) => option.id)).size).toBe(PROJECT_ICON_OPTIONS.length);
  });
});
