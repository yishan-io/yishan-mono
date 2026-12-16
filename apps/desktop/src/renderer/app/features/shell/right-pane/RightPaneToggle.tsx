import { Box } from "@mui/material";
import { useSidePanes } from "@renderer/app/contracts/sidePanes";
import { useSelectedWorkspace } from "@renderer/domains/workspace";
import { PaneToggleButton } from "@renderer/ui/common/PaneToggleButton";
import { useTranslation } from "react-i18next";
import { LuPanelRight } from "react-icons/lu";
import { PanelDots } from "./PanelDots";
import { availableRightPanels, rightPanels } from "./rightPanels";

/**
 * Opens and closes the right pane, at the far right of the window's top row. While the pane is closed, a dot
 * on it says a panel has something (green) or waits for the user (red). Nothing for a broken workspace.
 */
export function RightPaneToggle() {
  const { t } = useTranslation();
  const { rightCollapsed, onToggleRightPane } = useSidePanes();
  const { workspaceId, workspace, isGit } = useSelectedWorkspace();
  if (!onToggleRightPane || workspace?.state === "error") return null;

  const label = t("layout.toggleRightSidebar");
  return (
    <Box className="electron-webkit-app-region-no-drag" sx={{ position: "relative", display: "inline-flex", ml: 0.5 }}>
      <PaneToggleButton
        tooltipLabel={label}
        ariaLabel={label}
        icon={<LuPanelRight size={16} />}
        onClick={onToggleRightPane}
      />
      {rightCollapsed ? (
        <Box sx={{ position: "absolute", top: 4, right: 4, pointerEvents: "none", display: "flex" }}>
          <PanelDots panels={availableRightPanels(rightPanels, isGit)} workspaceId={workspaceId} />
        </Box>
      ) : null}
    </Box>
  );
}
