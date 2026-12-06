import type { SxProps, Theme } from "@mui/material/styles";

/** Shared button styling for vertically stacked app menu items. */
export const menuItemButtonSx: SxProps<Theme> = {
  justifyContent: "flex-start",
  color: "text.secondary",
  "&:hover": {
    bgcolor: "action.hover",
  },
};
