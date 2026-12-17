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
  /** The pane of the tab is the focused one: its current tab is a stronger pill. */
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

  // The current tab is a soft pill: the selected tone in the focused pane, one step quieter in the others.
  const pillColor = focused ? "action.selected" : "action.hover";
  const containerSx = {
    display: "flex",
    alignItems: "center",
    bgcolor: active ? pillColor : "transparent",
    height: 28,
    pl: 1,
    pr: 0.5,
    maxWidth: 200,
    minWidth: 0,
    flexShrink: 0,
    borderRadius: 1,
    position: "relative",
    transition: "background-color 120ms ease",
    "& .tab-close": {
      opacity: active ? 1 : 0,
      pointerEvents: active ? "auto" : "none",
      transition: "opacity 0.15s ease",
    },
    "&:hover": {
      bgcolor: active ? pillColor : "action.hover",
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
          py: 0.5,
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
        sx={{ color: "text.secondary", p: 0.25, display: "inline-flex" }}
      >
        {tab.pinned ? <LuPin size={12} /> : <LuX size={12} />}
      </IconButton>
    </Box>
  );
}
