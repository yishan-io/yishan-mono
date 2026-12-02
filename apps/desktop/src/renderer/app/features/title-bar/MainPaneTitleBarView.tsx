import { Box } from "@mui/material";
import { useWorkspacePaneVisibilityContext } from "@renderer/app/contracts/paneVisibility";
import { getRendererPlatform } from "@renderer/platform/platform";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuPanelLeft } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { DaemonVersionWarningControl } from "../launch/DaemonVersionWarningControl";
import { WorkspacePortsMenuControl } from "../main-workspace-shell/WorkspacePortsMenuControl";
import { ProjectCommandsMenu } from "./ProjectCommandsMenu";
import { ProjectSelector } from "./ProjectSelector";
import { WorkspaceSelector } from "./WorkspaceSelector";
import { useFullscreenDisplayMode } from "./useFullscreenDisplayMode";

/** The main pane title bar: project and workspace selectors, commands, ports and pane toggle. */
export function MainPaneTitleBarView() {
  const { t } = useTranslation();
  const { leftCollapsed, onToggleLeftPane } = useWorkspacePaneVisibilityContext();
  const platform = getRendererPlatform();
  const isFullscreen = useFullscreenDisplayMode();
  const toggleLabel = t("layout.toggleLeftSidebar");
  const shortcut = getShortcutDisplayLabelById("toggle-left-pane", platform);

  return (
    <PaneHeader
      showMacInset={platform === "darwin" && leftCollapsed && !isFullscreen}
      macInsetTestId="main-pane-macos-controls-inset"
    >
      <Box
        className="electron-webkit-app-region-no-drag"
        sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}
      >
        {leftCollapsed ? (
          <PaneToggleButton
            tooltipLabel={shortcut ? t("layout.toggleWithShortcut", { label: toggleLabel, shortcut }) : toggleLabel}
            ariaLabel={toggleLabel}
            icon={<LuPanelLeft size={16} />}
            onClick={onToggleLeftPane}
          />
        ) : null}
        <ProjectSelector />
        <LuChevronRight size={14} />
        <WorkspaceSelector />
      </Box>
      <Box className="electron-webkit-app-region-no-drag" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <ProjectCommandsMenu />
        <WorkspacePortsMenuControl />
        <DaemonVersionWarningControl />
      </Box>
    </PaneHeader>
  );
}
