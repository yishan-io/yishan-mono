import { describe, expect, it } from "vitest";
import {
  DESIGN_TOKEN_VERSION,
  SEMANTIC_COLOR_TOKENS,
  TYPOGRAPHY_TOKENS,
  createMuiThemeOptions,
  createReactNativeThemeTokens,
} from "./index";

function keyShape(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return typeof value;
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, keyShape(child)]),
  );
}

describe("token version exports", () => {
  it("exposes the v1 token contract", () => {
    expect(DESIGN_TOKEN_VERSION).toBe("v1");
  });

  it("keeps the same semantic keys in light and dark mode", () => {
    expect(keyShape(SEMANTIC_COLOR_TOKENS.dark)).toEqual(keyShape(SEMANTIC_COLOR_TOKENS.light));
  });

  it("keeps the editor font size inside its allowed range", () => {
    expect(TYPOGRAPHY_TOKENS.editorFontSizeMinPx).toBeLessThanOrEqual(TYPOGRAPHY_TOKENS.editorFontSizePx);
    expect(TYPOGRAPHY_TOKENS.editorFontSizePx).toBeLessThanOrEqual(TYPOGRAPHY_TOKENS.editorFontSizeMaxPx);
  });
});

describe("platform adapters", () => {
  it.each(["light", "dark"] as const)(
    "builds a MUI theme option payload for %s mode from the shared palette",
    (mode) => {
      const semantics = SEMANTIC_COLOR_TOKENS[mode];
      const muiOptions = createMuiThemeOptions(mode);

      expect(muiOptions.palette).toMatchObject({
        mode,
        background: { default: semantics.background.app },
        action: { hover: semantics.action.hover, selected: semantics.action.selected },
      });
    },
  );

  it("disables ripples on ButtonBase", () => {
    const muiOptions = createMuiThemeOptions("dark");

    expect(muiOptions.components.MuiButtonBase.defaultProps).toMatchObject({
      disableRipple: true,
      disableTouchRipple: true,
    });
  });

  it.each(["light", "dark"] as const)("builds a React Native token payload for %s mode", (mode) => {
    const nativeTheme = createReactNativeThemeTokens(mode);

    expect(nativeTheme.mode).toBe(mode);
    expect(nativeTheme.colors.backgroundApp).toBe(SEMANTIC_COLOR_TOKENS[mode].background.app);
  });
});
