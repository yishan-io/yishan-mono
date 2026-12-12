import type { GitDiffContent } from "@yishan-io/core/daemon/generated";

/** Git's own sign of a binary file: a NUL character in its content. */
const NUL = "\0";

/** Whether the two sides differ in text that can be shown line by line. */
export function hasTextDiff({ oldContent, newContent }: GitDiffContent): boolean {
  return oldContent !== newContent && !oldContent.includes(NUL) && !newContent.includes(NUL);
}

/** Lines added and deleted in all of a diff's hunks. */
export function countChangedLines(hunks: { additionLines: number; deletionLines: number }[]): {
  additions: number;
  deletions: number;
} {
  let additions = 0;
  let deletions = 0;
  for (const hunk of hunks) {
    additions += hunk.additionLines;
    deletions += hunk.deletionLines;
  }
  return { additions, deletions };
}

/** The app's text for a gap of unchanged lines, from the diff component's own ("12 unmodified lines"). */
export function unchangedLinesText(original: string, label: string): string {
  const lines = original.match(/\d+/)?.[0];
  return lines ? label.replace("{lines}", lines) : original;
}
