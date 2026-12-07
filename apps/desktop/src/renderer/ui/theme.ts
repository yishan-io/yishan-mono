import { createTheme } from "@mui/material/styles";
import { DARK_SURFACE_COLORS as _DARK_SURFACE_COLORS } from "@yishan-io/design-tokens/v1";
import type { DesignTokenThemeMode } from "@yishan-io/design-tokens/v1";
import { TYPOGRAPHY_TOKENS } from "@yishan-io/design-tokens/v1";
import { createMuiThemeOptions } from "@yishan-io/design-tokens/v1/mui";
import { type CSSProperties, createElement } from "react";
import { SelectChevron } from "./common/SelectChevron";

declare module "@mui/material/styles" {
  interface TypographyVariants {
    mono: CSSProperties;
  }
  interface TypographyVariantsOptions {
    mono?: CSSProperties;
  }
}

declare module "@mui/material/Typography" {
  interface TypographyPropsVariantOverrides {
    mono: true;
  }
}

declare module "@mui/material/IconButton" {
  interface IconButtonPropsSizeOverrides {
    xs: true;
  }
}

declare module "@mui/material/TextField" {
  interface TextFieldPropsSizeOverrides {
    xs: true;
  }
}

export type AppThemeMode = DesignTokenThemeMode;

/** Lucide icons as react-icons renders them: outlined, with Lucide's default 2px stroke. */
export const LUCIDE_ICON_SELECTOR = 'svg[fill="none"][stroke="currentColor"][stroke-width="2"]';
const ICON_STROKE_WIDTH = 1.5;
const BUTTON_ICON_SIZE = 14;
const BUTTON_HEIGHT = { medium: 32, small: 28 } as const;

/** Vertical padding of a single-line field: 6 + 20 (14px text at MUI's 1.4375em line) + 6 = 32px. */
const FIELD_PADDING_Y = 6;
const FIELD_HEIGHT = 32;

export const DARK_SURFACE_COLORS = _DARK_SURFACE_COLORS;

/**
 * Creates the renderer theme, including compact defaults for MUI `IconButton`
 * and `TextField` controls. Runtime controls inherit these defaults unless
 * their component contract explicitly overrides the size. It also adds a `mono`
 * text variant and an `xs` size for `IconButton` and `TextField`.
 *
 * Business-neutral root UI: Theme creation belongs to the Renderer; user
 * preference and mode resolution live in the Settings Domain.
 */
export function createAppTheme(mode: AppThemeMode) {
  const tokenThemeOptions = createMuiThemeOptions(mode);

  return createTheme({
    ...tokenThemeOptions,
    typography: {
      ...tokenThemeOptions.typography,
      mono: { fontFamily: TYPOGRAPHY_TOKENS.monoFontFamily, fontSize: "0.75rem", fontWeight: 400, lineHeight: 1.43 },
      // The one small-capitals label: table headers, list group titles, section labels.
      overline: {
        fontSize: "0.6875rem",
        fontWeight: 600,
        letterSpacing: "0.08em",
        lineHeight: 1.6,
        textTransform: "uppercase",
      },
    },
    components: {
      ...tokenThemeOptions.components,
      // Lucide draws a 2px line on a 24px grid; at our 12-16px that reads heavy, so every Lucide icon draws 1.5.
      // CSS beats the icon's own stroke-width attribute; filled brand logos carry no such attribute.
      MuiCssBaseline: {
        styleOverrides: { [LUCIDE_ICON_SELECTOR]: { strokeWidth: ICON_STROKE_WIDTH } },
      },
      // A button's icon is 14px like every other control icon; MUI would draw it at 18-22px.
      // Buttons are neutral unless they say otherwise: the theme color marks the one action a view asks for
      // (a contained submit, a page's Add), not every button. Neutral buttons still need MUI's missing hover
      // background, and an outline in the divider color rather than in full-strength text.
      MuiButton: {
        ...tokenThemeOptions.components.MuiButton,
        defaultProps: { color: "inherit" },
        // Variants, not style overrides: they carry a component's own specificity, so its `sx` still wins
        // (a hover-only outline, a custom color).
        variants: [
          // A medium button is as tall as a field (32px), a small one as a toolbar control (28px). MUI's 1.75 line
          // height left them at 36.5 and 31px, taller than the fields and icon buttons beside them.
          {
            props: { size: "medium" },
            style: { height: BUTTON_HEIGHT.medium, paddingTop: 0, paddingBottom: 0, lineHeight: "20px" },
          },
          {
            props: { size: "small" },
            style: { height: BUTTON_HEIGHT.small, paddingTop: 0, paddingBottom: 0, lineHeight: "18px" },
          },
          {
            props: { variant: "text", color: "inherit" },
            style: ({ theme }) => ({ "&:hover": { backgroundColor: theme.palette.action.hover } }),
          },
          {
            props: { variant: "outlined", color: "inherit" },
            style: ({ theme }) => ({
              borderColor: theme.palette.divider,
              "&:hover": { borderColor: theme.palette.text.disabled, backgroundColor: theme.palette.action.hover },
            }),
          },
        ],
        styleOverrides: {
          ...tokenThemeOptions.components.MuiButton?.styleOverrides,

          startIcon: { "& > *:nth-of-type(1)": { fontSize: BUTTON_ICON_SIZE } },
          endIcon: { "& > *:nth-of-type(1)": { fontSize: BUTTON_ICON_SIZE } },
        },
      },
      // A segmented choice sits among fields (a form, a filter row), so a small one is as tall as a field: 32px, 14px text.
      MuiToggleButton: {
        ...tokenThemeOptions.components.MuiToggleButton,
        variants: [
          {
            props: { size: "small" },
            style: {
              height: FIELD_HEIGHT,
              paddingTop: 0,
              paddingBottom: 0,
              fontSize: `${TYPOGRAPHY_TOKENS.body2FontSizeRem}rem`,
            },
          },
        ],
      },
      MuiIconButton: {
        ...tokenThemeOptions.components.MuiIconButton,
        defaultProps: {
          size: "small",
        },
        styleOverrides: {
          root: {
            ...tokenThemeOptions.components.MuiIconButton.styleOverrides.root,
            variants: [{ props: { size: "xs" }, style: { padding: 3, fontSize: "1.125rem" } }],
          },
        },
      },
      // One dialog layout: a 20px inset on every side, a 600-weight title, and actions on the inset's baseline.
      MuiDialogTitle: {
        styleOverrides: {
          root: { padding: "16px 20px 8px", fontSize: "1rem", fontWeight: 600, lineHeight: 1.5 },
        },
      },
      MuiDialogContent: {
        styleOverrides: {
          root: {
            padding: "8px 20px",
            ".MuiDialogTitle-root + &": { paddingTop: 8 },
            variants: [{ props: { dividers: true }, style: { padding: "12px 20px" } }],
          },
        },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: { padding: "12px 20px 16px" },
        },
      },
      // One field size everywhere: 14px text, as body2 and field labels, in a 32px single-line field.
      // `size="xs"` (28px) is for toolbars and search boxes, not forms.
      MuiInputBase: {
        styleOverrides: { root: { fontSize: `${TYPOGRAPHY_TOKENS.body2FontSizeRem}rem` } },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            "&.MuiInputBase-sizeSmall:not(.MuiInputBase-multiline):not(.MuiAutocomplete-inputRoot) .MuiOutlinedInput-input":
              { paddingTop: FIELD_PADDING_Y, paddingBottom: FIELD_PADDING_Y },
            // Focus changes the outline's color, not its width, so the field does not look heavier or shift.
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderWidth: 1 },
          },
        },
      },
      // Every dropdown ends in the same chevron, in the same place and color.
      MuiSelect: {
        // A bare Select (not a TextField select) is as small as a TextField.
        defaultProps: { IconComponent: SelectChevron, size: "small" },
        // 14px from the edge lines it up with the chevron the custom pickers put in an end adornment.
        styleOverrides: { icon: ({ theme }) => ({ right: 14, color: theme.palette.text.secondary }) },
      },
      MuiAutocomplete: {
        defaultProps: { popupIcon: createElement(SelectChevron), size: "small" },
        styleOverrides: {
          popupIndicator: ({ theme }) => ({ color: theme.palette.text.secondary }),
          // The root and the input share the field's padding so an autocomplete is as tall as a text field.
          root: {
            "& .MuiOutlinedInput-root.MuiInputBase-sizeSmall": {
              paddingTop: FIELD_PADDING_Y / 2,
              paddingBottom: FIELD_PADDING_Y / 2,
            },
            "& .MuiOutlinedInput-root.MuiInputBase-sizeSmall .MuiAutocomplete-input": {
              paddingTop: FIELD_PADDING_Y / 2,
              paddingBottom: FIELD_PADDING_Y / 2,
            },
          },
        },
      },
      MuiTextField: {
        defaultProps: {
          size: "small",
        },
        styleOverrides: {
          root: {
            variants: [
              {
                props: { size: "xs" },
                style: {
                  "& .MuiInputBase-root": { minHeight: 28 },
                  "& .MuiInputBase-input": { paddingTop: 4, paddingBottom: 4, fontSize: 13 },
                },
              },
            ],
          },
        },
      },
    },
  });
}
