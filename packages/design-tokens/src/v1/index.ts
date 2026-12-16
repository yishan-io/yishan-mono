/**
 * Stable token contract version exported by this package.
 */
export const DESIGN_TOKEN_VERSION = "v1" as const;

/**
 * Supported visual modes for semantic token selection.
 */
export type DesignTokenThemeMode = "light" | "dark";

/**
 * Shared typography token values reused by platform adapters.
 */
export const TYPOGRAPHY_TOKENS = {
  baseFontSizePx: 14,
  body2FontSizeRem: 0.875,
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  monoFontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
  editorFontSizePx: 13,
  editorFontSizeMinPx: 11,
  editorFontSizeMaxPx: 18,
} as const;

/**
 * Shared shape token values reused by platform adapters. Small radii: quiet surfaces, not pills.
 */
export const SHAPE_TOKENS = {
  borderRadiusSm: 3,
  borderRadiusMd: 6,
} as const;

/**
 * Shared elevation token values reused by platform adapters. Shadows are faint: hierarchy comes from
 * spacing and weight, and a floating surface is set apart by a hairline border more than by its shadow.
 */
export const ELEVATION_TOKENS = {
  light: {
    button: "0 1px 1px rgba(30, 35, 39, 0.08)",
    buttonHover: "0 1px 2px rgba(30, 35, 39, 0.12)",
    floating: "0 4px 16px rgba(30, 35, 39, 0.08)",
    dialog: "0 12px 32px rgba(30, 35, 39, 0.12)",
  },
  dark: {
    button: "0 1px 1px rgba(0, 0, 0, 0.2)",
    buttonHover: "0 1px 2px rgba(0, 0, 0, 0.28)",
    floating: "0 4px 16px rgba(0, 0, 0, 0.32)",
    dialog: "0 12px 32px rgba(0, 0, 0, 0.4)",
  },
} as const;

/**
 * Framework-agnostic primitive color values: cool rice paper and bluish ink, mineral green (石绿) as the one accent,
 * cinnabar (朱砂) for errors and the rare important notice.
 */
export const COLOR_PRIMITIVES = {
  brand: {
    leaf700: "#24594a",
    leaf600: "#2f6b5a",
    leaf500: "#38725f",
    leaf400: "#54c493",
    leaf300: "#8fc4ae",
    leaf200: "#a7d5c1",
    seal600: "#b03a27",
    seal400: "#ee8c76",
  },
  paper: {
    raised: "#fafaf8",
    canvas: "#f3f3ef",
    panel: "#ebebe6",
    hover: "#e5e6e1",
    selected: "#dadbd4",
    line: "#d5d6cf",
  },
  ink: {
    900: "#1e2327",
    700: "#353b40",
    600: "#525a60",
    500: "#6f777d",
  },
  slate: {
    canvas: "#2b3038",
    panel: "#292e36",
    raised: "#31363f",
    gutter: "#2e333c",
    activeLine: "#363c46",
    line: "#414754",
    fg: "#e7ebf0",
    muted: "#cfd5dd",
    faint: "#9ea7ba",
  },
} as const;

const LIGHT_SEMANTIC_COLORS = {
  text: {
    primary: COLOR_PRIMITIVES.ink[900],
    secondary: COLOR_PRIMITIVES.ink[600],
    contrastOnPrimary: COLOR_PRIMITIVES.paper.raised,
    accent: COLOR_PRIMITIVES.ink[700],
  },
  background: {
    app: COLOR_PRIMITIVES.paper.canvas,
    surface: COLOR_PRIMITIVES.paper.raised,
    editor: COLOR_PRIMITIVES.paper.raised,
    gutter: "#f5f5f2",
    activeLine: "#f0f1ec",
  },
  border: {
    default: COLOR_PRIMITIVES.paper.line,
    editor: "#dfe0da",
  },
  editor: {
    foreground: COLOR_PRIMITIVES.ink[900],
    lineHighlight: "#f0f1ec",
    selection: "#d3e3da",
    lineNumber: "#646c72",
    gutter: "#f5f5f2",
    cursor: COLOR_PRIMITIVES.ink[900],
  },
  syntax: {
    comment: "#626a70",
    keyword: "#7b3f8c",
    string: "#3c6b24",
    number: "#a1481c",
    constant: "#87631a",
    function: "#2a5d86",
    type: "#1d6870",
    tag: "#a83b26",
    attribute: "#5d5d1a",
    operator: "#42484d",
    delimiter: "#42484d",
    variable: COLOR_PRIMITIVES.ink[900],
  },
  action: {
    active: COLOR_PRIMITIVES.ink[600],
    hover: COLOR_PRIMITIVES.paper.hover,
    selected: COLOR_PRIMITIVES.paper.selected,
  },
  primary: COLOR_PRIMITIVES.brand.leaf600,
  secondary: COLOR_PRIMITIVES.paper.hover,
  status: {
    error: COLOR_PRIMITIVES.brand.seal600,
    warning: "#8a5f12",
    success: "#2f6b45",
    info: "#2a5d86",
  },
  tag: {
    amber: "#87631a",
    blue: "#2a5d86",
    green: "#2f6b45",
    purple: "#6d4a8f",
    red: COLOR_PRIMITIVES.brand.seal600,
    teal: "#1d6870",
  },
  gitDiff: {
    added: "#3f8a50",
    modified: "#3a72a8",
    deleted: "#c4513b",
    inline: {
      added: { foreground: "#1f5a2c", background: "#dcecd9" },
      deleted: { foreground: "#8a2716", background: "#f5ddd5" },
    },
    pierreFallback: { added: "#0dbe4e", deleted: "#ff2e3f" },
  },
  skill: "#6d4a8f",
} as const;

/**
 * Dark: the slate of the earlier dark theme, mid-dark with bright secondary text, which reads more comfortably
 * than a near-black or a flat grey. Accents are clear, not pastel: on a mid-dark ground a pale colour reads grey.
 */
const DARK_SEMANTIC_COLORS = {
  text: {
    primary: COLOR_PRIMITIVES.slate.fg,
    secondary: COLOR_PRIMITIVES.slate.muted,
    contrastOnPrimary: "#0f1d1c",
    accent: "#dde2e9",
  },
  background: {
    app: COLOR_PRIMITIVES.slate.canvas,
    surface: COLOR_PRIMITIVES.slate.raised,
    editor: COLOR_PRIMITIVES.slate.panel,
    gutter: COLOR_PRIMITIVES.slate.gutter,
    activeLine: COLOR_PRIMITIVES.slate.activeLine,
  },
  border: {
    default: COLOR_PRIMITIVES.slate.line,
    editor: "#4a5160",
  },
  editor: {
    foreground: "#d4dbe8",
    lineHighlight: COLOR_PRIMITIVES.slate.activeLine,
    selection: "#54c49340",
    lineNumber: COLOR_PRIMITIVES.slate.faint,
    gutter: COLOR_PRIMITIVES.slate.gutter,
    cursor: "#d7deef",
  },
  syntax: {
    comment: COLOR_PRIMITIVES.slate.faint,
    keyword: "#cc98e3",
    string: "#a8d47f",
    number: "#e8a173",
    constant: "#e0c070",
    function: "#7fbfe8",
    type: "#6fd3c2",
    tag: "#ec9178",
    attribute: "#d9c97a",
    operator: "#c0c8d8",
    delimiter: "#c0c8d8",
    variable: "#d4dbe8",
  },
  action: {
    active: COLOR_PRIMITIVES.slate.muted,
    hover: "rgba(221, 226, 233, 0.12)",
    selected: "rgba(221, 226, 233, 0.08)",
  },
  primary: COLOR_PRIMITIVES.brand.leaf400,
  secondary: "#3f5750",
  status: {
    error: COLOR_PRIMITIVES.brand.seal400,
    warning: "#e2b55f",
    success: "#86d98f",
    info: "#64b1ec",
  },
  tag: {
    amber: "#e2b55f",
    blue: "#7fbfe8",
    green: "#86d98f",
    purple: "#cc98e3",
    red: "#ec9178",
    teal: "#6fd3c2",
  },
  gitDiff: {
    added: "#4fbf63",
    modified: "#58a8e8",
    deleted: "#e5604a",
    inline: {
      added: { foreground: "#97e09b", background: "rgba(79, 191, 99, 0.18)" },
      deleted: { foreground: "#f4a291", background: "rgba(229, 96, 74, 0.18)" },
    },
    pierreFallback: { added: "#0dbe4e", deleted: "#ff2e3f" },
  },
  skill: "#cc98e3",
} as const;

/**
 * Framework-agnostic semantic color values for each mode.
 */
export const SEMANTIC_COLOR_TOKENS = {
  light: LIGHT_SEMANTIC_COLORS,
  dark: DARK_SEMANTIC_COLORS,
} as const;

/**
 * Shared editor surface colors used by both desktop and mobile presentation layers.
 */
export const EDITOR_SURFACE_COLORS = {
  light: {
    mainPane: SEMANTIC_COLOR_TOKENS.light.background.editor,
    gutter: SEMANTIC_COLOR_TOKENS.light.background.gutter,
    activeLine: SEMANTIC_COLOR_TOKENS.light.background.activeLine,
    border: SEMANTIC_COLOR_TOKENS.light.border.editor,
  },
  dark: {
    mainPane: SEMANTIC_COLOR_TOKENS.dark.background.editor,
    elevated: SEMANTIC_COLOR_TOKENS.dark.background.surface,
    gutter: SEMANTIC_COLOR_TOKENS.dark.background.gutter,
    activeLine: SEMANTIC_COLOR_TOKENS.dark.background.activeLine,
    border: SEMANTIC_COLOR_TOKENS.dark.border.default,
  },
} as const;

/**
 * Backward-compatible dark surface aliases currently used by desktop renderer views.
 */
export const DARK_SURFACE_COLORS = EDITOR_SURFACE_COLORS.dark;

/**
 * Returns one semantic color token group for a selected mode.
 */
export function getSemanticColorTokens(mode: DesignTokenThemeMode) {
  return SEMANTIC_COLOR_TOKENS[mode];
}
