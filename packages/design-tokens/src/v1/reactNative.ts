import {
  type DesignTokenThemeMode,
  ELEVATION_TOKENS,
  SEMANTIC_COLOR_TOKENS,
  SHAPE_TOKENS,
  TYPOGRAPHY_TOKENS,
} from "./index";

/**
 * React Native-friendly token bundle produced from shared semantic tokens.
 */
export type ReactNativeThemeTokens = {
  mode: DesignTokenThemeMode;
  colors: {
    textPrimary: string;
    textSecondary: string;
    primary: string;
    secondary: string;
    backgroundApp: string;
    backgroundSurface: string;
    borderDefault: string;
    actionActive: string;
    actionHover: string;
    actionSelected: string;
    /** Background of inline code and code blocks. */
    codeBackground: string;
    /**
     * Status and git colors: amber waits for the user, blue runs, green adds or passes, red deletes or fails,
     * purple is merged, teal is approved.
     */
    tag: { amber: string; blue: string; green: string; purple: string; red: string; teal: string };
    /** Added and deleted lines of a diff. */
    diff: { addedText: string; addedBackground: string; deletedText: string; deletedBackground: string };
  };
  typography: {
    fontFamily: string;
    bodyFontSize: number;
    captionFontSize: number;
  };
  shape: {
    borderRadiusSm: number;
    borderRadiusMd: number;
  };
  /** Icon sizes for touch screens: small marks in text, the default in buttons and rows, large in headers. */
  iconSize: { sm: number; md: number; lg: number };
  elevation: {
    buttonShadow: string;
    buttonHoverShadow: string;
  };
};

/** Icon sizes in points; a step above the desktop's 12/14/16 px, for touch. */
const REACT_NATIVE_ICON_SIZES = { sm: 14, md: 18, lg: 22 } as const;

/**
 * Creates one React Native adapter payload for use with `StyleSheet.create` and custom theming layers.
 */
export function createReactNativeThemeTokens(mode: DesignTokenThemeMode): ReactNativeThemeTokens {
  const semantics = SEMANTIC_COLOR_TOKENS[mode];
  const elevation = mode === "dark" ? ELEVATION_TOKENS.dark : ELEVATION_TOKENS.light;

  return {
    mode,
    colors: {
      textPrimary: semantics.text.primary,
      textSecondary: semantics.text.secondary,
      primary: semantics.primary,
      secondary: semantics.secondary,
      backgroundApp: semantics.background.app,
      backgroundSurface: semantics.background.surface,
      borderDefault: semantics.border.default,
      actionActive: semantics.action.active,
      actionHover: semantics.action.hover,
      actionSelected: semantics.action.selected,
      codeBackground: semantics.editor.lineHighlight,
      tag: {
        amber: semantics.tag.amber,
        blue: semantics.tag.blue,
        green: semantics.tag.green,
        purple: semantics.tag.purple,
        red: semantics.tag.red,
        teal: semantics.tag.teal,
      },
      diff: {
        addedText: semantics.gitDiff.inline.added.foreground,
        addedBackground: semantics.gitDiff.inline.added.background,
        deletedText: semantics.gitDiff.inline.deleted.foreground,
        deletedBackground: semantics.gitDiff.inline.deleted.background,
      },
    },
    typography: {
      fontFamily: TYPOGRAPHY_TOKENS.fontFamily,
      bodyFontSize: TYPOGRAPHY_TOKENS.baseFontSizePx,
      captionFontSize: TYPOGRAPHY_TOKENS.body2FontSizeRem * TYPOGRAPHY_TOKENS.baseFontSizePx,
    },
    shape: {
      borderRadiusSm: SHAPE_TOKENS.borderRadiusSm,
      borderRadiusMd: SHAPE_TOKENS.borderRadiusMd,
    },
    iconSize: REACT_NATIVE_ICON_SIZES,
    elevation: {
      buttonShadow: elevation.button,
      buttonHoverShadow: elevation.buttonHover,
    },
  };
}
