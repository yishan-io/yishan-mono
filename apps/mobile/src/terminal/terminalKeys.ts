/** The keys of the key row and what each sends to the shell. */
export const KEY_ROW = [
  { label: "esc", data: "\u001b" },
  { label: "tab", data: "\t" },
  { label: "↑", data: "\u001b[A" },
  { label: "↓", data: "\u001b[B" },
  { label: "←", data: "\u001b[D" },
  { label: "→", data: "\u001b[C" },
  { label: "⏎", data: "\r" },
] as const;

/** Ctrl with a letter or one of @[\]^_ as the control character it types; null for other keys. */
export function controlCharacter(key: string): string | null {
  if (key.length !== 1) return null;
  const code = key.toUpperCase().charCodeAt(0);
  if (code >= 0x40 && code <= 0x5f) return String.fromCharCode(code - 0x40);
  if (key === "?") return "\u007f";
  return null;
}

/** Cells that fit a box, for a monospace font whose cells measure `cell`. */
export function fitCells(
  box: { width: number; height: number },
  cell: { width: number; height: number },
): { cols: number; rows: number } | null {
  if (cell.width <= 0 || cell.height <= 0 || box.width <= 0 || box.height <= 0) return null;
  return {
    cols: Math.max(20, Math.floor(box.width / cell.width)),
    rows: Math.max(5, Math.floor(box.height / cell.height)),
  };
}
