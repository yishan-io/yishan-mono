import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The phone cannot import the desktop's react-icons table, and vitest cannot load lucide-react-native (it needs
 * React Native), so this test compares the two source tables as text: each icon id must map to the same Lucide name.
 * The phone imports a name that shadows a global (`Map`) by its `…Icon` alias.
 */
const DESKTOP_TABLE = path.resolve(__dirname, "../../../../desktop/src/renderer/ui/project/projectIconGlyphs.ts");
const MOBILE_TABLE = path.resolve(__dirname, "projectIconGlyphs.ts");

function readTable(file: string, prefix: string): Map<string, string> {
  const source = readFileSync(file, "utf8");
  const body = source.split("_ICON_BY_ID: Record<string, ")[1]?.split("};")[0] ?? "";
  const entries = [...body.matchAll(new RegExp(`^\\s*"?([\\w-]+)"?:\\s*${prefix}(\\w+),`, "gm"))];
  return new Map(entries.map((entry) => [entry[1] ?? "", (entry[2] ?? "").replace(/(?<=Map)Icon$/, "")]));
}

describe("project icon glyphs", () => {
  it("maps every icon id to the desktop's Lucide icon", () => {
    const desktop = readTable(DESKTOP_TABLE, "Lu");
    const mobile = readTable(MOBILE_TABLE, "");
    expect(desktop.size).toBeGreaterThan(100);
    expect(Object.fromEntries(mobile)).toEqual(Object.fromEntries(desktop));
  });
});
