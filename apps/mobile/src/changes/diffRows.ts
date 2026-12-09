import { structuredPatch } from "diff";

/** One row of a unified diff as the phone shows it. */
export type DiffRow =
  | { kind: "hunk"; key: string; text: string }
  | { kind: "gap"; key: string; lines: number }
  | { kind: "context" | "added" | "deleted"; key: string; line: number; text: string };

const CONTEXT_LINES = 3;

/**
 * The unified diff of two versions of a file: hunk headers, the lines around
 * each change, and a gap row for the unchanged lines left out between hunks.
 */
export function toDiffRows(oldContent: string, newContent: string): DiffRow[] {
  const patch = structuredPatch("a", "b", oldContent, newContent, "", "", { context: CONTEXT_LINES });
  const rows: DiffRow[] = [];
  let previousOldEnd = 1;
  for (const [index, hunk] of patch.hunks.entries()) {
    const skipped = hunk.oldStart - previousOldEnd;
    if (index > 0 && skipped > 0) rows.push({ kind: "gap", key: `gap-${index}`, lines: skipped });
    rows.push({
      kind: "hunk",
      key: `hunk-${index}`,
      text: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
    });
    let oldLine = hunk.oldStart;
    let newLine = hunk.newStart;
    for (const [offset, line] of hunk.lines.entries()) {
      const key = `${index}-${offset}`;
      const marker = line[0];
      const text = line.slice(1);
      if (marker === "+") rows.push({ kind: "added", key, line: newLine++, text });
      else if (marker === "-") rows.push({ kind: "deleted", key, line: oldLine++, text });
      else if (marker === " ") {
        rows.push({ kind: "context", key, line: newLine, text });
        oldLine++;
        newLine++;
      }
      // "\ No newline at end of file" carries no line of its own.
    }
    previousOldEnd = hunk.oldStart + hunk.oldLines;
  }
  return rows;
}

/** Lines added and deleted in the rows. */
export function countDiffRows(rows: DiffRow[]): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const row of rows) {
    if (row.kind === "added") additions++;
    else if (row.kind === "deleted") deletions++;
  }
  return { additions, deletions };
}
