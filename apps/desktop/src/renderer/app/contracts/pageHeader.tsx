import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowLeft, LuPanelLeft } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../shortcuts/shortcutDisplay";
import { useIsFullscreen } from "./fullscreen";
import { useSidePanes } from "./sidePanes";

type Props = {
  /** The page's icon, drawn before the title; a page opened from a list shows a back button instead. */
  icon?: ReactNode;
  title: string;
  /** Goes back to the list this page was opened from: draws a back button in place of the icon. */
  onBack?: () => void;
  backLabel?: string;
  /** The page's buttons at the right end: its Add (an `AddButton`) or its few actions. */
  actions?: ReactNode;
  "data-testid"?: string;
};

/**
 * The header of a main-area page (tasks, scheduled jobs, overview): the sidebar toggle when the sidebar is hidden, the
 * page's icon or a back button, its title, and its actions at the right end. Every page draws it, so they line up.
 */
export function PageHeader({ icon, title, onBack, backLabel, actions, "data-testid": testId }: Props) {
  const { t } = useTranslation();
  const { leftCollapsed, onToggleLeftPane } = useSidePanes();
  const isFullscreen = useIsFullscreen();
  const platform = getRendererPlatform();
  const toggleLabel = t("layout.toggleLeftSidebar");
  const shortcut = getShortcutDisplayLabelById("toggle-left-pane", platform);
  const back = backLabel ?? t("common.actions.back");

  return (
    // No fill of its own: the header sits on the page's fill, so no band parts it from the body.
    <PaneHeader showMacInset={platform === "darwin" && leftCollapsed && !isFullscreen} bgcolor="transparent">
      <Box data-testid={testId} sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flex: 1 }}>
        {leftCollapsed ? (
          <PaneToggleButton
            tooltipLabel={shortcut ? t("layout.toggleWithShortcut", { label: toggleLabel, shortcut }) : toggleLabel}
            ariaLabel={toggleLabel}
            icon={<LuPanelLeft size={16} />}
            onClick={onToggleLeftPane}
          />
        ) : null}
        {onBack ? (
          <Tooltip title={back}>
            <IconButton className="electron-webkit-app-region-no-drag" aria-label={back} onClick={onBack}>
              <LuArrowLeft size={16} />
            </IconButton>
          </Tooltip>
        ) : icon ? (
          <Box component="span" sx={{ display: "inline-flex", color: "text.secondary" }}>
            {icon}
          </Box>
        ) : null}
        <Typography variant="body2" component="h1" noWrap sx={{ m: 0, fontWeight: 600 }}>
          {title}
        </Typography>
      </Box>
      {actions ? (
        <Box
          className="electron-webkit-app-region-no-drag"
          sx={{ display: "flex", alignItems: "center", gap: ICON_BUTTON_GAP, flexShrink: 0 }}
        >
          {actions}
        </Box>
      ) : null}
    </PaneHeader>
  );
}
