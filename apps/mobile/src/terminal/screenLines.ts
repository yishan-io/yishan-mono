import type { IBuffer, IBufferCell } from "@xterm/headless";

/** The terminal's colors; the same as the desktop's terminal. */
export const TERMINAL_COLORS = { background: "#2b3038", foreground: "#e7ebf0", cursor: "#e7ebf0" };

/** xterm's 16 ANSI colors. */
const ANSI = [
  "#2e3436",
  "#cc0000",
  "#4e9a06",
  "#c4a000",
  "#3465a4",
  "#75507b",
  "#06989a",
  "#d3d7cf",
  "#555753",
  "#ef2929",
  "#8ae234",
  "#fce94f",
  "#729fcf",
  "#ad7fa8",
  "#34e2e2",
  "#eeeeec",
];
const CUBE = [0, 95, 135, 175, 215, 255];

const hex = (value: number) => value.toString(16).padStart(2, "0");

/** One of the 256 palette colors as #rrggbb. */
export function paletteColor(index: number): string {
  if (index < 16) return ANSI[index] ?? TERMINAL_COLORS.foreground;
  if (index < 232) {
    const n = index - 16;
    return `#${hex(CUBE[Math.floor(n / 36)] ?? 0)}${hex(CUBE[Math.floor(n / 6) % 6] ?? 0)}${hex(CUBE[n % 6] ?? 0)}`;
  }
  const gray = 8 + (index - 232) * 10;
  return `#${hex(gray)}${hex(gray)}${hex(gray)}`;
}

/** A run of cells with the same look. */
export type ScreenSpan = {
  text: string;
  color?: string;
  background?: string;
  bold?: boolean;
  faint?: boolean;
  italic?: boolean;
  underline?: boolean;
};

/** One row of the screen; `key` changes whenever what it shows changes. */
export type ScreenLine = { key: string; spans: ScreenSpan[] };

function foreground(cell: IBufferCell): string | undefined {
  if (cell.isFgRGB()) return `#${cell.getFgColor().toString(16).padStart(6, "0")}`;
  if (cell.isFgPalette()) return paletteColor(cell.getFgColor());
  return undefined;
}

function background(cell: IBufferCell): string | undefined {
  if (cell.isBgRGB()) return `#${cell.getBgColor().toString(16).padStart(6, "0")}`;
  if (cell.isBgPalette()) return paletteColor(cell.getBgColor());
  return undefined;
}

function cellStyle(cell: IBufferCell, isCursor: boolean): Omit<ScreenSpan, "text"> {
  let color = foreground(cell);
  let bg = background(cell);
  if (cell.isInverse() !== 0) {
    [color, bg] = [bg ?? TERMINAL_COLORS.background, color ?? TERMINAL_COLORS.foreground];
  }
  if (isCursor) {
    [color, bg] = [TERMINAL_COLORS.background, TERMINAL_COLORS.cursor];
  }
  const style: Omit<ScreenSpan, "text"> = {};
  if (color) style.color = color;
  if (bg) style.background = bg;
  if (cell.isBold()) style.bold = true;
  if (cell.isDim()) style.faint = true;
  if (cell.isItalic()) style.italic = true;
  if (cell.isUnderline()) style.underline = true;
  return style;
}

const sameStyle = (a: Omit<ScreenSpan, "text">, b: Omit<ScreenSpan, "text">) =>
  a.color === b.color &&
  a.background === b.background &&
  a.bold === b.bold &&
  a.faint === b.faint &&
  a.italic === b.italic &&
  a.underline === b.underline;

/** One buffer row as spans; trailing blank cells without a background are left out. */
function readLine(buffer: IBuffer, y: number, cursorX: number | null, cell: IBufferCell): ScreenSpan[] {
  const line = buffer.getLine(y);
  if (!line) return [];
  const spans: ScreenSpan[] = [];
  let current: ScreenSpan | null = null;
  let end = line.length;
  while (end > 0) {
    const last = line.getCell(end - 1, cell);
    if (!last || (last.getChars() !== "" && last.getChars() !== " ") || background(last) || end - 1 === cursorX) break;
    end--;
  }
  for (let x = 0; x < end; x++) {
    const read = line.getCell(x, cell);
    if (!read || read.getWidth() === 0) continue; // the second half of a wide character
    const text = read.getChars() || " ";
    const style = cellStyle(read, x === cursorX);
    if (current && sameStyle(current, style)) current.text += text;
    else {
      current = { text, ...style };
      spans.push(current);
    }
  }
  return spans;
}

/** The buffer's rows, scrollback first, with the cursor drawn as a block. */
export function readScreen(buffer: IBuffer, showCursor: boolean): ScreenLine[] {
  const cell = buffer.getNullCell();
  const cursorRow = buffer.baseY + buffer.cursorY;
  const lines: ScreenLine[] = [];
  for (let y = 0; y < buffer.length; y++) {
    const spans = readLine(buffer, y, showCursor && y === cursorRow ? buffer.cursorX : null, cell);
    lines.push({ key: `${y}:${JSON.stringify(spans)}`, spans });
  }
  return lines;
}
