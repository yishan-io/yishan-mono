import { Box, ButtonBase } from "@mui/material";
import { sidebarItemSx } from "@renderer/ui/common/sidebarItem";
import type { ReactNode } from "react";

type Props = {
  label: string;
  ariaLabel?: string;
  isSelected: boolean;
  onClick: () => void;
  /** Shown at the end of the row, such as a count. */
  trailing?: ReactNode;
};

/** One entry of the sidebar's top navigation: text only, as tall as the workspace rows below it. */
export function NavItem({ label, ariaLabel, isSelected, onClick, trailing }: Props) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-pressed={isSelected}
      sx={sidebarItemSx(isSelected)}
    >
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        {label}
      </Box>
      {trailing}
    </ButtonBase>
  );
}
