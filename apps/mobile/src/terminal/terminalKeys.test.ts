import { describe, expect, it } from "vitest";

import { controlCharacter, fitCells } from "./terminalKeys";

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
