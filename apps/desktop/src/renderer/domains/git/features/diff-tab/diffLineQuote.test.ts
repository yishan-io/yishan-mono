import { parseDiffFromFile } from "@pierre/diffs";
import { describe, expect, it } from "vitest";
import { quoteDiffLines } from "./diffLineQuote";

const OLD = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].join("\n");
const NEW = ["one", "two", "THREE", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"].join("\n");
const fileDiff = parseDiffFromFile({ name: "src/a.ts", contents: OLD }, { name: "src/a.ts", contents: NEW });

describe("quoteDiffLines", () => {
  it("quotes a changed line with the line it replaced, numbered in the new file", () => {
    expect(quoteDiffLines(fileDiff, { start: 3, side: "deletions", end: 3, endSide: "additions" })).toEqual({
      text: "-three\n+THREE",
      file: { path: "src/a.ts", side: "new", startLine: 3, endLine: 3 },
    });
  });

  it("quotes kept lines around a change, in diff order whichever end came first", () => {
    expect(quoteDiffLines(fileDiff, { start: 4, side: "additions", end: 2, endSide: "additions" })).toEqual({
      text: " two\n-three\n+THREE\n four",
      file: { path: "src/a.ts", side: "new", startLine: 2, endLine: 4 },
    });
  });

  it("numbers removed lines alone in the old file", () => {
    expect(quoteDiffLines(fileDiff, { start: 3, side: "deletions", end: 3 })?.file).toEqual({
      path: "src/a.ts",
      side: "old",
      startLine: 3,
      endLine: 3,
    });
  });

  it("quotes kept lines outside the hunks when the whole file is shown", () => {
    expect(quoteDiffLines(fileDiff, { start: 7, side: "additions", end: 8 })?.text).toBe(" seven\n eight");
  });

  it("is null for a line the diff does not have", () => {
    expect(quoteDiffLines(fileDiff, { start: 40, side: "additions", end: 41 })).toBeNull();
  });
});
