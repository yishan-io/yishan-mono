import type { SxProps, Theme } from "@mui/material/styles";

/** Height of one row in the left sidebar: a nav entry, a project or a workspace. */
export const SIDEBAR_ITEM_HEIGHT = 30;

/** Width of the leading icon column, so icons and labels line up across sidebar rows. */
export const SIDEBAR_ICON_SLOT = 20;

/** Size of a glyph drawn inside the icon column. */
export const SIDEBAR_ICON_SIZE = 16;

/** Theme spacing between a sidebar row's icon, label and trailing parts. */
export const SIDEBAR_ITEM_GAP = 1;

/** One indent level in the sidebar tree: the icon column plus the gap, so a child's icon sits under its parent's label. */
export const SIDEBAR_INDENT = 3.5;

/** The leading icon column of a sidebar row. */
export const sidebarIconSlotSx: SxProps<Theme> = {
  width: SIDEBAR_ICON_SLOT,
  height: SIDEBAR_ICON_SLOT,
  flexShrink: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  color: "text.secondary",
};

/** The shared look of a sidebar row: height, inset, radius, label type and selected and hover backgrounds. */
export function sidebarItemSx(isSelected: boolean) {
  return {
    width: "100%",
    height: SIDEBAR_ITEM_HEIGHT,
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: SIDEBAR_ITEM_GAP,
    px: 1,
    borderRadius: 1,
    cursor: "pointer",
    userSelect: "none",
    typography: "body2",
    color: "text.primary",
    textAlign: "left",
    bgcolor: isSelected ? "action.selected" : "transparent",
    "&:hover": { bgcolor: isSelected ? "action.selected" : "action.hover" },
  };
}
