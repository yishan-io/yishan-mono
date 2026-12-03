import { describe, expect, it } from "vitest";
import { editorPreference } from "./editorPreference";

describe("editorPreference", () => {
  it.each([undefined, { codeTheme: "gone", fontSize: "big", wordWrap: "no" }])(
    "uses the defaults for what is missing or invalid: %j",
    (stored) => {
      expect(editorPreference.parse(stored)).toEqual({ codeTheme: "yishan", fontSize: 13, wordWrap: true });
    },
  );

  it.each([
    [99, 18],
    [1, 11],
    [14.4, 14],
  ])("keeps a font size of %d within range, as %d", (fontSize, expected) => {
    expect(editorPreference.parse({ codeTheme: "dracula", fontSize, wordWrap: false })).toEqual({
      codeTheme: "dracula",
      fontSize: expected,
      wordWrap: false,
    });
  });
});
