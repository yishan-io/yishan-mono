import { describe, expect, it } from "vitest";
import {
  COLOR_PRIMITIVES,
  createMuiThemeOptions,
  createReactNativeThemeTokens,
  DESIGN_TOKEN_VERSION,
  ELEVATION_TOKENS,
  SEMANTIC_COLOR_TOKENS,
  TYPOGRAPHY_TOKENS,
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

  it.each(["light", "dark"] as const)("keeps %s editor colors in hex, the only form Monaco parses", (mode) => {
    for (const color of Object.values(SEMANTIC_COLOR_TOKENS[mode].editor)) {
      expect(color).toMatch(/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    }
  });

  it("keeps the editor font size inside its allowed range", () => {
    expect(TYPOGRAPHY_TOKENS.editorFontSizeMinPx).toBeLessThanOrEqual(TYPOGRAPHY_TOKENS.editorFontSizePx);
    expect(TYPOGRAPHY_TOKENS.editorFontSizePx).toBeLessThanOrEqual(TYPOGRAPHY_TOKENS.editorFontSizeMaxPx);
  });
});

describe("ink-and-paper palette", () => {
  it("puts light mode on cool rice paper with mineral green as the one accent", () => {
    expect(SEMANTIC_COLOR_TOKENS.light.background.app).toBe(COLOR_PRIMITIVES.paper.canvas);
    expect(SEMANTIC_COLOR_TOKENS.light.text.primary).toBe(COLOR_PRIMITIVES.ink[900]);
    expect(SEMANTIC_COLOR_TOKENS.light.primary).toBe(COLOR_PRIMITIVES.brand.leaf600);
  });

  it("keeps cinnabar for errors only", () => {
    expect(SEMANTIC_COLOR_TOKENS.light.status.error).toBe(COLOR_PRIMITIVES.brand.seal600);
    expect(SEMANTIC_COLOR_TOKENS.dark.status.error).toBe(COLOR_PRIMITIVES.brand.seal400);
  });

  it("has no amber brand primitives left", () => {
    expect(Object.keys(COLOR_PRIMITIVES.brand).some((name) => name.startsWith("amber"))).toBe(false);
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

  it.each(["light", "dark"] as const)("maps the %s status colors onto the MUI palette", (mode) => {
    const { status } = SEMANTIC_COLOR_TOKENS[mode];

    expect(createMuiThemeOptions(mode).palette).toMatchObject({
      error: { main: status.error },
      warning: { main: status.warning },
      success: { main: status.success },
      info: { main: status.info },
    });
  });

  it.each(["light", "dark"] as const)("floats %s menus on a hairline border and a faint shadow", (mode) => {
    const paper = createMuiThemeOptions(mode).components.MuiMenu.styleOverrides.paper;

    expect(paper).toMatchObject({
      border: `1px solid ${SEMANTIC_COLOR_TOKENS[mode].border.default}`,
      boxShadow: ELEVATION_TOKENS[mode].floating,
    });
  });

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
