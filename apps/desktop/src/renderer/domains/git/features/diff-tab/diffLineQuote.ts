import type { FileDiffMetadata, SelectedLineRange, SelectionSide } from "@pierre/diffs";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";

/** One line of a diff as the user sees it: kept, removed or added, with its numbers in each version. */
type DiffRow = { kind: "context" | "removed" | "added"; oldLine?: number; newLine?: number; text: string };

const ROW_PREFIX: Record<DiffRow["kind"], string> = { context: " ", removed: "-", added: "+" };

/**
 * The quote of the lines selected in a file's diff: the diff text of the lines
 * between the selection's ends (each line starting with " ", "-" or "+"), and
 * where they are. The numbers count in the new version when any selected line
 * is in it, else in the old. Null when an end is not a line of the diff.
 */
export function quoteDiffLines(fileDiff: FileDiffMetadata, range: SelectedLineRange): SideQuestionQuote | null {
  const rows = diffRows(fileDiff);
  const first = rows.findIndex((row) => isLine(row, range.start, range.side));
  const last = rows.findIndex((row) => isLine(row, range.end, range.endSide ?? range.side));
  if (first < 0 || last < 0) return null;
  const selected = rows.slice(Math.min(first, last), Math.max(first, last) + 1);
  const newLines = selected.flatMap((row) => (row.newLine === undefined ? [] : [row.newLine]));
  const lines = newLines.length > 0 ? newLines : selected.flatMap((row) => (row.oldLine ? [row.oldLine] : []));
  return {
    text: selected.map((row) => `${ROW_PREFIX[row.kind]}${row.text}`).join("\n"),
    file: {
      path: fileDiff.name,
      side: newLines.length > 0 ? "new" : "old",
      startLine: Math.min(...lines),
      endLine: Math.max(...lines),
    },
  };
}

/** Whether the row is line `line` of the side: removed lines are on the old side, added ones on the new. */
function isLine(row: DiffRow, line: number, side: SelectionSide | undefined): boolean {
  if (side === "deletions") return row.kind !== "added" && row.oldLine === line;
  return row.kind !== "removed" && row.newLine === line;
}

/**
 * The rows of the diff in order. With the whole files known, the kept lines
 * between hunks are rows too, as the diff can show them; a diff read from a
 * patch only has its hunks.
 */
function diffRows(fileDiff: FileDiffMetadata): DiffRow[] {
  const rows: DiffRow[] = [];
  const oldText = (index: number) => stripNewline(fileDiff.deletionLines[index]);
  const newText = (index: number) => stripNewline(fileDiff.additionLines[index]);
  let oldLine = 1;
  let newLine = 1;
  const keepUntil = (newEnd: number) => {
    for (; newLine < newEnd; oldLine++, newLine++) rows.push(contextRow(oldLine, newLine, newText(newLine - 1)));
  };

  for (const hunk of fileDiff.hunks) {
    if (fileDiff.isPartial) [oldLine, newLine] = [hunk.deletionStart, hunk.additionStart];
    else keepUntil(hunk.additionStart);
    for (const content of hunk.hunkContent) {
      if (content.type === "context") {
        for (let i = 0; i < content.lines; i++, oldLine++, newLine++)
          rows.push(contextRow(oldLine, newLine, newText(content.additionLineIndex + i)));
        continue;
      }
      for (let i = 0; i < content.deletions; i++, oldLine++)
        rows.push({ kind: "removed", oldLine, text: oldText(content.deletionLineIndex + i) });
      for (let i = 0; i < content.additions; i++, newLine++)
        rows.push({ kind: "added", newLine, text: newText(content.additionLineIndex + i) });
    }
  }

  if (!fileDiff.isPartial) keepUntil(fileDiff.additionLines.length + 1);
  return rows;
}

function contextRow(oldLine: number, newLine: number, text: string): DiffRow {
  return { kind: "context", oldLine, newLine, text };
}

function stripNewline(line: string | undefined): string {
  return (line ?? "").replace(/\r?\n$/, "");
}
