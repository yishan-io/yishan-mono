import {
  DARK_SURFACE_COLORS,
  type DesignTokenThemeMode,
  ELEVATION_TOKENS,
  SEMANTIC_COLOR_TOKENS,
  SHAPE_TOKENS,
  TYPOGRAPHY_TOKENS,
} from "./index";

/**
 * Builds Material UI theme options from shared token semantics.
 */
export function createMuiThemeOptions(mode: DesignTokenThemeMode) {
  const semantics = SEMANTIC_COLOR_TOKENS[mode];
  const elevation = ELEVATION_TOKENS[mode];
  const listItemButtonSelectedOverrides = {
    "&.Mui-selected": {
      backgroundColor: semantics.action.selected,
    },
    "&.Mui-selected:hover": {
      backgroundColor: semantics.action.hover,
    },
  };
  const dialogPaperOverrides = {
    backgroundColor: semantics.background.surface,
    backgroundImage: "none",
    border: `1px solid ${semantics.border.default}`,
    boxShadow: elevation.dialog,
  };
  // Menus and popovers float on a hairline border and a faint shadow, not on MUI's heavy elevation.
  const floatingSurfaceOverrides = {
    backgroundColor: semantics.background.surface,
    backgroundImage: "none",
    border: `1px solid ${semantics.border.default}`,
    boxShadow: elevation.floating,
  };

  const palette = {
    mode,
    primary: {
      main: semantics.primary,
      contrastText: semantics.text.contrastOnPrimary,
    },
    secondary: {
      main: semantics.secondary,
      contrastText: semantics.text.accent,
    },
    error: { main: semantics.status.error },
    warning: { main: semantics.status.warning },
    success: { main: semantics.status.success },
    info: { main: semantics.status.info },
    background: {
      default: semantics.background.app,
      paper: semantics.background.surface,
    },
    divider: semantics.border.default,
    text: {
      primary: semantics.text.primary,
      secondary: semantics.text.secondary,
    },
    action: {
      active: semantics.action.active,
      hover: semantics.action.hover,
      selected: semantics.action.selected,
    },
  };

  return {
    palette,
    shape: {
      borderRadius: SHAPE_TOKENS.borderRadiusMd,
    },
    typography: {
      fontSize: TYPOGRAPHY_TOKENS.baseFontSizePx,
      fontFamily: TYPOGRAPHY_TOKENS.fontFamily,
      body2: {
        fontSize: `${TYPOGRAPHY_TOKENS.body2FontSizeRem}rem`,
      },
    },
    components: {
      MuiButtonBase: {
        defaultProps: {
          disableRipple: true,
          disableTouchRipple: true,
        },
      },
      MuiTooltip: {
        defaultProps: {
          arrow: true,
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: SHAPE_TOKENS.borderRadiusMd,
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            borderRadius: SHAPE_TOKENS.borderRadiusSm,
            "&.MuiButton-contained": {
              boxShadow: elevation.button,
            },
            "&.MuiButton-contained:hover": {
              boxShadow: elevation.buttonHover,
            },
          },
          contained: {
            boxShadow: elevation.button,
            "&:hover": {
              boxShadow: elevation.buttonHover,
            },
          },
        },
      },
      // Only a group of contained buttons is raised, once for the whole group; outlined and text groups stay flat.
      MuiButtonGroup: {
        styleOverrides: {
          root: {
            boxShadow: "none",
            "&.MuiButtonGroup-contained:not(.MuiButtonGroup-disableElevation)": { boxShadow: elevation.button },
          },
          grouped: {
            boxShadow: "none",
          },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: { textTransform: "none" },
        },
      },
      MuiMenuItem: {
        defaultProps: {
          dense: true,
        },
        styleOverrides: {
          root: {
            fontSize: "0.82rem",
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            ...listItemButtonSelectedOverrides,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            ...dialogPaperOverrides,
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            ...floatingSurfaceOverrides,
          },
        },
      },
      MuiPopover: {
        styleOverrides: {
          paper: {
            ...floatingSurfaceOverrides,
          },
        },
      },
    },
  };
}
