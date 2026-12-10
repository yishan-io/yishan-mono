import { describe, expect, it } from "vitest";

import { BACKSPACE, KEY_ROW, controlCharacter, fitCells, keyData } from "./terminalKeys";

describe("controlCharacter", () => {
  it("turns letters and @[\\]^_ into control characters", () => {
    expect(controlCharacter("c")).toBe("\u0003");
    expect(controlCharacter("D")).toBe("\u0004");
    expect(controlCharacter("[")).toBe("\u001b");
    expect(controlCharacter("1")).toBeNull();
  });
});

describe("fitCells", () => {
  it("fits whole cells into the box, with a usable minimum", () => {
    expect(fitCells({ width: 360, height: 400 }, { width: 7.2, height: 16 })).toEqual({ cols: 50, rows: 25 });
    expect(fitCells({ width: 50, height: 20 }, { width: 7.2, height: 16 })).toEqual({ cols: 20, rows: 5 });
    expect(fitCells({ width: 360, height: 400 }, { width: 0, height: 16 })).toBeNull();
  });
});

describe("keyData", () => {
  const key = (label: string) => KEY_ROW.find((entry) => entry.label === label) ?? { label, data: "" };

  it("sends back-tab and shifted arrows with shift held", () => {
    expect(keyData(key("tab"), false)).toBe("\t");
    expect(keyData(key("tab"), true)).toBe("\u001b[Z");
    expect(keyData(key("↑"), true)).toBe("\u001b[1;2A");
  });

  it("sends keys shift does not change as they are", () => {
    expect(keyData(key("esc"), true)).toBe("\u001b");
    expect(keyData(key("⌫"), true)).toBe(BACKSPACE);
  });
});
