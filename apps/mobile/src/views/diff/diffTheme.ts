import { type ThemeRegistrationResolved, registerCustomTheme } from "@pierre/diffs";
import { SEMANTIC_COLOR_TOKENS } from "@yishan-io/design-tokens";
import type { CSSProperties } from "react";

/** The app's light or dark look. */
export type DiffThemeMode = "light" | "dark";

/** The name a mode's code theme is registered under. */
export function diffThemeName(mode: DiffThemeMode): string {
  return `yishan-${mode}`;
}

/** A code theme with the design tokens' syntax colors; a later rule wins over an earlier one of the same length. */
function buildTheme(mode: DiffThemeMode): ThemeRegistrationResolved {
  const { syntax, editor, background } = SEMANTIC_COLOR_TOKENS[mode];
  const rules: [scope: string[], foreground: string][] = [
    [["comment", "punctuation.definition.comment"], syntax.comment],
    [["string", "constant.other.color", "markup.inline.raw"], syntax.string],
    [["keyword", "storage", "constant.language", "markup.heading", "entity.name.section"], syntax.keyword],
    [["keyword.operator", "storage.type.function.arrow"], syntax.operator],
    [["punctuation"], syntax.delimiter],
    [["constant.numeric", "keyword.other.unit"], syntax.number],
    [["constant"], syntax.constant],
    [["entity.name.function", "support.function"], syntax.function],
    [["entity.name.type", "entity.name.class", "support.type", "support.class"], syntax.type],
    [["entity.name.tag"], syntax.tag],
    [["entity.other.attribute-name", "support.type.property-name"], syntax.attribute],
    [["variable"], syntax.variable],
  ];
  return {
    name: diffThemeName(mode),
    type: mode,
    fg: editor.foreground,
    bg: background.editor,
    colors: { "editor.foreground": editor.foreground, "editor.background": background.editor },
    settings: [
      { settings: { foreground: editor.foreground, background: background.editor } },
      ...rules.map(([scope, foreground]) => ({ scope, settings: { foreground } })),
    ],
  };
}

for (const mode of ["light", "dark"] as const) {
  registerCustomTheme(diffThemeName(mode), () => Promise.resolve(buildTheme(mode)));
}

/** The diff element's colors and text size, with the same added and deleted colors as the desktop's diff. */
export function diffStyle(mode: DiffThemeMode): CSSProperties {
  const { gitDiff, editor, background } = SEMANTIC_COLOR_TOKENS[mode];
  const variables: Record<string, string> = {
    "--diffs-font-family": "Menlo, monospace",
    "--diffs-font-size": "12px",
    "--diffs-line-height": "20px",
    "--diffs-bg": background.editor,
    "--diffs-fg": editor.foreground,
    "--diffs-bg-context-override": background.editor,
    "--diffs-bg-context-gutter-override": editor.gutter,
    "--diffs-bg-separator-override": editor.gutter,
    "--diffs-fg-number-override": editor.lineNumber,
    "--diffs-addition-color-override": gitDiff.added,
    "--diffs-deletion-color-override": gitDiff.deleted,
    "--diffs-modified-color-override": gitDiff.modified,
    "--diffs-bg-addition-emphasis-override": `${gitDiff.added}55`,
    "--diffs-bg-deletion-emphasis-override": `${gitDiff.deleted}55`,
  };
  // The page's root is a flex row, in which the element would otherwise have no width.
  return { display: "block", width: "100%", minWidth: 0, ...variables };
}

/** The page around the diff. Without a fixed text size iOS enlarges wide text, and rows miss their expected height. */
export function pageCss(mode: DiffThemeMode): string {
  const { background } = SEMANTIC_COLOR_TOKENS[mode];
  return `html,body{margin:0;background:${background.editor};-webkit-text-size-adjust:100%;text-size-adjust:100%}`;
}
