/** The modifier keys' caps; like the other keys' labels, they read the same in every language. */
export const MODIFIER_LABELS = { ctrl: "ctrl", shift: "shift" } as const;

/** What a terminal sends for backspace: DEL. */
export const BACKSPACE = "\u007f";

/** A key of the key row: what it sends to the shell, and with shift held, where shift changes it. */
export type TerminalKey = { label: string; data: string; shifted?: string };

/** The keys of the key row, as xterm sends them. Shift turns tab into back-tab and adds itself to the arrows. */
export const KEY_ROW: readonly TerminalKey[] = [
  { label: "esc", data: "\u001b" },
  { label: "tab", data: "\t", shifted: "\u001b[Z" },
  { label: "↑", data: "\u001b[A", shifted: "\u001b[1;2A" },
  { label: "↓", data: "\u001b[B", shifted: "\u001b[1;2B" },
  { label: "←", data: "\u001b[D", shifted: "\u001b[1;2D" },
  { label: "→", data: "\u001b[C", shifted: "\u001b[1;2C" },
  { label: "⌫", data: BACKSPACE },
  { label: "⏎", data: "\r" },
];

/** What a key of the row sends, with shift held or not. */
export function keyData(key: TerminalKey, isShift: boolean): string {
  return isShift && key.shifted ? key.shifted : key.data;
}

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
