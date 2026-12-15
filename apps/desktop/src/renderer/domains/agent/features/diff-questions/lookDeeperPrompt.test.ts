import { describe, expect, it } from "vitest";
import { lookDeeperPrompt } from "./lookDeeperPrompt";

const quote = { text: "-a\n+b", file: { path: "src/a.ts", side: "new", startLine: 3, endLine: 5 } };

describe("lookDeeperPrompt", () => {
  it("names the lines, quotes the diff and asks the question", () => {
    const prompt = lookDeeperPrompt(quote, " Why a map? ");
    expect(prompt).toContain("lines 3-5 of src/a.ts, as they are after the change");
    expect(prompt).toContain("<diff>\n-a\n+b\n</diff>");
    expect(prompt).toContain("\nWhy a map?\n");
    expect(prompt).toContain("cannot change files");
  });

  it("asks how the code works without a question, and names a single removed line", () => {
    const removed = { ...quote, file: { ...quote.file, side: "old", startLine: 7, endLine: 7 } };
    const prompt = lookDeeperPrompt(removed, "");
    expect(prompt).toContain("line 7 of src/a.ts, as it is before the change");
    expect(prompt).toContain("How does this code work, and what does it affect?");
  });
});
