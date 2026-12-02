import { Box, IconButton, Menu, MenuItem } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuColumns2, LuRows2 } from "react-icons/lu";
import type { PaneLeaf, SplitDirection } from "../../../state/split-pane";
import { splitSelectedTab } from "../paneActions";

/** Moves the selected tab of the pane into a new pane to the right or below. */
export function SplitButton({ workspaceId, pane }: { workspaceId: string; pane: PaneLeaf }) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const split = (direction: SplitDirection) => {
    splitSelectedTab(workspaceId, pane.id, direction);
    setAnchorEl(null);
  };

  return (
    <>
      <IconButton
        aria-label={t("tabs.split.label")}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        disabled={!pane.selectedTabId}
        sx={{ flexShrink: 0, alignSelf: "center", color: "text.secondary" }}
      >
        <LuColumns2 size={16} />
      </IconButton>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        slotProps={{ paper: { sx: { minWidth: 160 } } }}
      >
        <MenuItem onClick={() => split("horizontal")} sx={{ gap: 1 }}>
          <LuColumns2 size={14} />
          <Box component="span">{t("tabs.split.right")}</Box>
        </MenuItem>
        <MenuItem onClick={() => split("vertical")} sx={{ gap: 1 }}>
          <LuRows2 size={14} />
          <Box component="span">{t("tabs.split.down")}</Box>
        </MenuItem>
      </Menu>
    </>
  );
}
