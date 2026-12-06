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
    },
    components: {
      ...tokenThemeOptions.components,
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
      // Every dropdown ends in the same chevron, in the same place and color.
      MuiSelect: {
        defaultProps: { IconComponent: SelectChevron },
        // 14px from the edge lines it up with the chevron the custom pickers put in an end adornment.
        styleOverrides: { icon: ({ theme }) => ({ right: 14, color: theme.palette.text.secondary }) },
      },
      MuiAutocomplete: {
        defaultProps: { popupIcon: createElement(SelectChevron) },
        styleOverrides: { popupIndicator: ({ theme }) => ({ color: theme.palette.text.secondary }) },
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
