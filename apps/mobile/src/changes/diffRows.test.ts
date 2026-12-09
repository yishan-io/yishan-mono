import { describe, expect, it } from "vitest";

import { countDiffRows, toDiffRows } from "./diffRows";

const lines = (count: number, change?: { at: number; text: string }) =>
  `${Array.from({ length: count }, (_, i) => (change && i + 1 === change.at ? change.text : `line ${i + 1}`)).join("\n")}\n`;

describe("toDiffRows", () => {
  it("numbers added lines by the new file and deleted lines by the old one", () => {
    const rows = toDiffRows(lines(5), lines(5, { at: 3, text: "changed" }));
    expect(
      rows.map((row) => (row.kind === "hunk" || row.kind === "gap" ? row.kind : `${row.kind}:${row.line}`)),
    ).toEqual(["hunk", "context:1", "context:2", "deleted:3", "added:3", "context:4", "context:5"]);
    expect(countDiffRows(rows)).toEqual({ additions: 1, deletions: 1 });
  });

  it("puts a gap with the skipped line count between hunks", () => {
    const before = lines(40);
    const after = lines(40, { at: 2, text: "first" }).replace("line 38\n", "last\n");
    const gap = toDiffRows(before, after).find((row) => row.kind === "gap");
    // Hunk one covers lines 1-5, hunk two starts at line 35.
    expect(gap).toMatchObject({ kind: "gap", lines: 29 });
  });

  it("shows a new file as added lines only", () => {
    const rows = toDiffRows("", "a\nb\n");
    expect(countDiffRows(rows)).toEqual({ additions: 2, deletions: 0 });
  });

  it("has no rows when nothing changed", () => {
    expect(toDiffRows("same\n", "same\n")).toEqual([]);
  });
});
