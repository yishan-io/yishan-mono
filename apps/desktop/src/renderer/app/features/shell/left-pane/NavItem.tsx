import { Box, ButtonBase } from "@mui/material";
import { SIDEBAR_ICON_SIZE, sidebarIconSlotSx, sidebarItemSx } from "@renderer/ui/common/sidebarItem";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";

type Props = {
  icon: IconType;
  label: string;
  ariaLabel?: string;
  isSelected: boolean;
  onClick: () => void;
  /** Shown at the end of the row, such as a count. */
  trailing?: ReactNode;
};

/** One entry of the sidebar's top navigation, styled like the workspace rows below it. */
export function NavItem({ icon: Icon, label, ariaLabel, isSelected, onClick, trailing }: Props) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-pressed={isSelected}
      sx={sidebarItemSx(isSelected)}
    >
      <Box component="span" sx={sidebarIconSlotSx}>
        <Icon size={SIDEBAR_ICON_SIZE} />
      </Box>
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        {label}
      </Box>
      {trailing}
    </ButtonBase>
  );
}
