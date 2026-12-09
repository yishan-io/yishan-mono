import { Terminal } from "@xterm/headless";
import { describe, expect, it } from "vitest";

import { paletteColor, readScreen } from "./screenLines";

async function screenOf(output: string, showCursor = false) {
  const xterm = new Terminal({ cols: 20, rows: 3, allowProposedApi: true });
  await new Promise<void>((resolve) => xterm.write(output, resolve));
  return readScreen(xterm.buffer.active, showCursor);
}

describe("readScreen", () => {
  it("groups cells of the same look into spans and drops trailing blanks", async () => {
    const [first, second] = await screenOf("ok \u001b[1;31mfail\u001b[0m\r\nnext");
    expect(first?.spans).toEqual([{ text: "ok " }, { text: "fail", color: paletteColor(1), bold: true }]);
    expect(second?.spans).toEqual([{ text: "next" }]);
  });

  it("draws the cursor as an inverted cell", async () => {
    const lines = await screenOf("$ ", true);
    expect(lines[0]?.spans.at(-1)).toMatchObject({ text: " ", background: "#e7ebf0" });
  });

  it("changes a line's key only when what it shows changes", async () => {
    const before = await screenOf("same\r\nold");
    const after = await screenOf("same\r\nnew");
    expect(after[0]?.key).toBe(before[0]?.key);
    expect(after[1]?.key).not.toBe(before[1]?.key);
  });
});

describe("paletteColor", () => {
  it("covers the ANSI colors, the color cube and the grays", () => {
    expect(paletteColor(9)).toBe("#ef2929");
    expect(paletteColor(16)).toBe("#000000");
    expect(paletteColor(231)).toBe("#ffffff");
    expect(paletteColor(232)).toBe("#080808");
  });
});
