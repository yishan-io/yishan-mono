import { Box } from "@mui/material";
import { useIsFullscreen } from "@renderer/app/contracts/fullscreen";
import { useSidePanes } from "@renderer/app/contracts/sidePanes";
import { usePreference } from "@renderer/domains/preferences";
import { UsageMonitor, usageMonitorPreference } from "@renderer/domains/subscription-usage";
import { PortsControl, portsControlPreference, terminalSessionStore } from "@renderer/domains/terminal";
import { CommandsMenu, ProjectSelector, WorkspaceSelector } from "@renderer/domains/workspace";
import { getRendererPlatform } from "@renderer/platform/platform";
import { PaneHeader } from "@renderer/ui/common/PaneHeader";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import { useTranslation } from "react-i18next";
import { LuPanelLeft } from "react-icons/lu";
import { getShortcutDisplayLabelById } from "../../../../shortcuts/shortcutDisplay";
import { DaemonVersionWarning } from "./DaemonVersionWarning";

/** The main pane title bar: project and workspace selectors, commands, ports, subscription usage and pane toggle. */
export function TitleBar() {
  const { t } = useTranslation();
  const { leftCollapsed, onToggleLeftPane } = useSidePanes();
  const platform = getRendererPlatform();
  const isFullscreen = useIsFullscreen();
  // Switched in Settings; a widget waits for its switch to load, so a hidden one never fetches.
  const usageMonitor = usePreference(usageMonitorPreference);
  const portsControl = usePreference(portsControlPreference);
  const runInTerminal = (workspaceId: string, launchCommand: string) => {
    terminalSessionStore.getState().open({ workspaceId, title: t("terminal.title"), launchCommand });
  };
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
        <WorkspaceSelector />
      </Box>
      <Box className="electron-webkit-app-region-no-drag" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
        <CommandsMenu onRun={runInTerminal} />
        {portsControl?.isEnabled ? <PortsControl /> : null}
        {usageMonitor?.isEnabled ? <UsageMonitor /> : null}
        <DaemonVersionWarning />
      </Box>
    </PaneHeader>
  );
}
