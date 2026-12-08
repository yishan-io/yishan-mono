import { SEMANTIC_COLOR_TOKENS } from "@yishan-io/design-tokens";
import { createCssThemeVariables as createLatestCssThemeVariables } from "@yishan-io/design-tokens/css";
import { type CssThemeVariables, createCssThemeVariables } from "@yishan-io/design-tokens/v1/css";
import { describe, expect, it } from "vitest";

describe("createCssThemeVariables", () => {
  it.each(["light", "dark"] as const)("returns a complete --yishan-color-* map for %s mode", (mode) => {
    const variables: CssThemeVariables = createCssThemeVariables(mode);
    const entries = Object.entries(variables);

    expect(entries.length).toBeGreaterThan(0);
    for (const [name, value] of entries) {
      expect(name).toMatch(/^--yishan-color-[a-z-]+$/);
      expect(value).toEqual(expect.any(String));
      expect(value).not.toBe("");
    }
  });

  it("exposes the same variable names in light and dark mode", () => {
    expect(Object.keys(createCssThemeVariables("dark"))).toEqual(Object.keys(createCssThemeVariables("light")));
  });

  it.each(["light", "dark"] as const)("takes its values from the %s semantic tokens", (mode) => {
    const variables = createCssThemeVariables(mode);
    const semantics = SEMANTIC_COLOR_TOKENS[mode];

    expect(variables["--yishan-color-background-app"]).toBe(semantics.background.app);
    expect(variables["--yishan-color-syntax-keyword"]).toBe(semantics.syntax.keyword);
    expect(variables["--yishan-color-git-inline-added-background"]).toBe(semantics.gitDiff.inline.added.background);
  });

  it("exposes the versioned factory through the latest CSS subpath alias", () => {
    expect(createLatestCssThemeVariables("dark")).toEqual(createCssThemeVariables("dark"));
  });
});
