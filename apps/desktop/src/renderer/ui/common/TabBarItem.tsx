import { Box, type BoxProps, ButtonBase, IconButton } from "@mui/material";
import type { Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuPin, LuX } from "react-icons/lu";

type Props = Omit<BoxProps, "onDoubleClick" | "onSelect"> & {
  tab: { id: string; title: string; pinned: boolean; modified?: boolean; isPreview?: boolean };
  icon?: ReactNode;
  /** Shown after the title, outside the select button (it may have its own click). */
  trailing?: ReactNode;
  active: boolean;
  /** The pane of the tab is the active one: the active tab gets a primary left edge. */
  focused: boolean;
  /** The side of the tab a dragged tab would land on. */
  dropPosition?: "before" | "after";
  dragged?: boolean;
  onSelect: () => void;
  onDoubleClick: () => void;
  onClose: () => void;
  onUnpin: () => void;
};

const dirtyDotSx = {
  width: 6,
  height: 6,
  borderRadius: "50%",
  bgcolor: "primary.main",
  flexShrink: 0,
} as const;

/** One tab of a tab bar: icon, unsaved dot, title, and a close or unpin button. Other props go to its box. */
export function TabBarItem({
  tab,
  icon,
  trailing,
  active,
  focused,
  dropPosition,
  dragged = false,
  onSelect,
  onDoubleClick,
  onClose,
  onUnpin,
  ...boxProps
}: Props) {
  const { t } = useTranslation();

  const containerSx = {
    display: "flex",
    alignItems: "center",
    bgcolor: active ? "background.default" : "transparent",
    px: 2,
    width: 180,
    flexShrink: 0,
    position: "relative",
    zIndex: active ? 1 : 0,
    mb: active ? "-1px" : 0,
    transition: "background-color 120ms ease",
    borderRight: "1px solid",
    borderRightColor: "divider",
    ...(active
      ? {
          borderLeft: "1px solid",
          borderLeftColor: focused ? "primary.main" : "divider",
          "&::after": {
            content: '""',
            position: "absolute",
            left: 0,
            right: 0,
            bottom: -1,
            height: 2,
            bgcolor: "background.default",
          },
        }
      : {}),
    "& .tab-close": {
      opacity: 0,
      pointerEvents: "none",
      transition: "opacity 0.15s ease",
    },
    "&:hover": {
      bgcolor: active ? "background.default" : "action.hover",
    },
    "&:hover .tab-close": {
      opacity: 1,
      pointerEvents: "auto",
    },
    "& .tab-content": {
      flexGrow: 1,
      minWidth: 0,
    },
    cursor: boxProps.draggable ? "grab" : "default",
    ...(dropPosition && {
      boxShadow: (theme: Theme) =>
        `inset ${dropPosition === "before" ? "2px" : "-2px"} 0 0 ${theme.palette.primary.main}`,
    }),
    opacity: dragged ? 0.9 : 1,
  };

  return (
    <Box {...boxProps} sx={containerSx}>
      <ButtonBase
        className="tab-content"
        onClick={onSelect}
        onDoubleClick={onDoubleClick}
        sx={{
          typography: "body2",
          color: active ? "text.primary" : "text.secondary",
          py: 1,
          pl: 0.5,
          pr: 0.25,
          whiteSpace: "nowrap",
          display: "flex",
          alignItems: "center",
          gap: 0.5,
        }}
      >
        {icon ? <Box sx={{ flexShrink: 0, display: "inline-flex" }}>{icon}</Box> : null}
        {tab.modified ? (
          <Box component="span" data-testid={`tab-dirty-dot-${tab.id}`} aria-hidden sx={dirtyDotSx} />
        ) : null}
        <Box
          component="span"
          style={{ fontStyle: tab.isPreview ? "italic" : "normal" }}
          sx={{ overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}
        >
          {tab.title || t("tabs.untitled")}
        </Box>
      </ButtonBase>
      {trailing}
      <IconButton
        className={tab.pinned ? "tab-pin" : "tab-close"}
        aria-label={t(tab.pinned ? "tabs.actions.unpin" : "tabs.actions.close")}
        onClick={(event) => {
          event.stopPropagation();
          (tab.pinned ? onUnpin : onClose)();
        }}
        sx={{ color: active ? "text.primary" : "text.secondary", p: 0.5, mr: -2, display: "inline-flex" }}
      >
        {tab.pinned ? <LuPin size={14} /> : <LuX size={14} />}
      </IconButton>
    </Box>
  );
}
