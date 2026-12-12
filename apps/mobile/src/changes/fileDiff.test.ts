import { describe, expect, it } from "vitest";

import { countChangedLines, hasTextDiff, unchangedLinesText } from "./fileDiff";

describe("hasTextDiff", () => {
  it.each([
    ["an edited file", "a\n", "b\n", true],
    ["an added file", "", "b\n", true],
    ["a deleted file", "a\n", "", true],
    ["a file with the same text", "a\n", "a\n", false],
    ["a changed binary file", "a\0", "b\0", false],
    ["an added binary file", "", "\0PNG", false],
  ])("for %s", (_name, oldContent, newContent, expected) => {
    expect(hasTextDiff({ oldContent, newContent })).toBe(expected);
  });
});

describe("countChangedLines", () => {
  it("adds up the hunks", () => {
    const hunks = [
      { additionLines: 2, deletionLines: 1 },
      { additionLines: 0, deletionLines: 4 },
    ];
    expect(countChangedLines(hunks)).toEqual({ additions: 2, deletions: 5 });
  });
});

describe("unchangedLinesText", () => {
  it("puts the number into the app's text", () => {
    expect(unchangedLinesText("12 unmodified lines", "{lines} 行未改动")).toBe("12 行未改动");
  });

  it("gives the same text when it runs again on its own result", () => {
    expect(unchangedLinesText("12 行未改动", "{lines} 行未改动")).toBe("12 行未改动");
  });

  it("keeps a text without a number", () => {
    expect(unchangedLinesText("Unmodified", "{lines} unchanged")).toBe("Unmodified");
  });
});
