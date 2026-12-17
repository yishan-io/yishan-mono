import { Box } from "@mui/material";
import { useIsFullscreen } from "@renderer/app/contracts/fullscreen";
import { useSidePanes } from "@renderer/app/contracts/sidePanes";
import { ProjectSelector, WorkspaceSelector } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { MAC_WINDOW_CONTROLS_INSET_WIDTH } from "@renderer/ui/common/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import { useTranslation } from "react-i18next";
import { LuPanelLeft } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";

/**
 * The start of the window's top row while the sidebar is hidden: room for the macOS window controls,
 * the sidebar toggle and the project and workspace selectors. Nothing while the sidebar shows.
 */
export function WindowLead() {
  const { t } = useTranslation();
  const { leftCollapsed, onToggleLeftPane } = useSidePanes();
  const isFullscreen = useIsFullscreen();
  const platform = getRendererPlatform();
  if (!leftCollapsed) return null;

  const toggleLabel = t("layout.toggleLeftSidebar");
  const shortcut = getShortcutDisplayLabelById("toggle-left-pane", platform);
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexShrink: 0, minWidth: 0, mr: 1 }}>
      {platform === "darwin" && !isFullscreen ? (
        <Box data-testid="window-lead-macos-inset" sx={{ width: MAC_WINDOW_CONTROLS_INSET_WIDTH - 12 }} />
      ) : null}
      <Box className="electron-webkit-app-region-no-drag" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <PaneToggleButton
          tooltipLabel={shortcut ? t("layout.toggleWithShortcut", { label: toggleLabel, shortcut }) : toggleLabel}
          ariaLabel={toggleLabel}
          icon={<LuPanelLeft size={16} />}
          onClick={onToggleLeftPane}
        />
        <ProjectSelector />
        <WorkspaceSelector />
      </Box>
    </Box>
  );
}
