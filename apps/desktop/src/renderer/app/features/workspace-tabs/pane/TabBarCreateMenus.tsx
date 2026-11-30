import { Box, Menu, MenuItem, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { LuColumns2, LuRows2 } from "react-icons/lu";
import type { TabBarCreateOption } from "./TabBar";

type CreateMenuOption = {
  option: TabBarCreateOption;
  label: string;
  icon: ReactNode;
  shortcutLabel: string | null;
};

type CreateTabMenuProps = {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  options: CreateMenuOption[];
  disabled?: boolean;
  createMenuLabel: string;
  onCreateTab: (option: TabBarCreateOption) => void;
};

export function CreateTabMenu({
  anchorEl,
  onClose,
  options,
  disabled,
  createMenuLabel,
  onCreateTab,
}: CreateTabMenuProps) {
  return (
    <Menu
      anchorEl={anchorEl}
      open={Boolean(anchorEl)}
      onClose={onClose}
      slotProps={{ paper: { sx: { minWidth: 220 } } }}
    >
      {options.map((item) => (
        <Box key={item.option}>
          <MenuItem
            onClick={() => {
              onCreateTab(item.option);
              onClose();
            }}
            disabled={disabled}
            sx={{ gap: 1 }}
            aria-label={`${createMenuLabel}: ${item.label}`}
          >
            {item.icon}
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, width: "100%" }}>
              <Box component="span">{item.label}</Box>
              {item.shortcutLabel ? (
                <Typography
                  variant="caption"
                  component="span"
                  aria-hidden="true"
                  sx={{
                    color: "text.secondary",
                    fontSize: 13,
                    lineHeight: 1,
                  }}
                >
                  {item.shortcutLabel}
                </Typography>
              ) : null}
            </Box>
          </MenuItem>
        </Box>
      ))}
    </Menu>
  );
}

type SplitPaneMenuProps = {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  disabled?: boolean;
  selectedTabId: string;
  onSplitRight?: () => void;
  onSplitDown?: () => void;
};

export function SplitPaneMenu({
  anchorEl,
  onClose,
  disabled,
  selectedTabId,
  onSplitRight,
  onSplitDown,
}: SplitPaneMenuProps) {
  return (
    <Menu
      anchorEl={anchorEl}
      open={Boolean(anchorEl)}
      onClose={onClose}
      slotProps={{ paper: { sx: { minWidth: 160 } } }}
    >
      {onSplitRight && (
        <MenuItem
          onClick={() => {
            onSplitRight();
            onClose();
          }}
          disabled={disabled || !selectedTabId}
          sx={{ gap: 1 }}
        >
          <LuColumns2 size={14} />
          <Box component="span">Split Right</Box>
        </MenuItem>
      )}
      {onSplitDown && (
        <MenuItem
          onClick={() => {
            onSplitDown();
            onClose();
          }}
          disabled={disabled || !selectedTabId}
          sx={{ gap: 1 }}
        >
          <LuRows2 size={14} />
          <Box component="span">Split Down</Box>
        </MenuItem>
      )}
    </Menu>
  );
}
