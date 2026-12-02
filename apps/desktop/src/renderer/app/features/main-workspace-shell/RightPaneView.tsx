import { Box } from "@mui/material";
import { DEFAULT_RIGHT_PANE_TAB, layoutStore } from "@renderer/app/state/layoutStore";
import { supportsGitFeatures } from "@renderer/domains/workspace";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import { resolveActiveRightPanelId, rightPanels } from "../../registry/rightPanels";
import { useSelectedWorkspaceWithProject } from "../../selectors";

export type RightPaneViewProps = {
  onToggleRightPane?: () => void;
};

/**
 * Renders the right pane's panels from the registered list, keeping all mounted.
 * The tab bar and pane header are managed externally by MainPaneView.
 * For error (broken) workspaces the right pane is hidden entirely by
 * MainPaneView; this view only serves healthy workspaces.
 */
export function RightPaneView({ onToggleRightPane: _onToggleRightPane }: RightPaneViewProps = {}) {
  const { selectedWorkspaceId, selectedWorkspace, selectedProject } = useSelectedWorkspaceWithProject();
  const activeRightPaneTab = layoutStore(
    (state) => state.rightPaneTabByWorkspaceId[selectedWorkspaceId] ?? DEFAULT_RIGHT_PANE_TAB,
  );

  // Non-git projects only have the panels that do not need git: fall back
  // when the persisted selection points at a git-only panel.
  // Folder workspaces have no real project (undefined). Derive git capability
  // from the workspace first so folders never resolve to git-capable.
  const gitCapable = !isFolderWorkspace(selectedWorkspace) && supportsGitFeatures(selectedProject?.sourceType);
  const activePanelId = resolveActiveRightPanelId(rightPanels, activeRightPaneTab, gitCapable);

  return (
    <Box
      data-testid="dashboard-sidebar"
      sx={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        width: "100%",
        minWidth: 0,
        height: "100%",
        overflow: "hidden",
      }}
    >
      {rightPanels.map((panel) => {
        const active = activePanelId === panel.id;
        return (
          <Box
            key={panel.id}
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              visibility: active ? "visible" : "hidden",
              zIndex: active ? 1 : 0,
              minWidth: 0,
              minHeight: 0,
              overflow: "hidden",
            }}
          >
            {panel.render({ workspaceId: selectedWorkspaceId, active })}
          </Box>
        );
      })}
    </Box>
  );
}
