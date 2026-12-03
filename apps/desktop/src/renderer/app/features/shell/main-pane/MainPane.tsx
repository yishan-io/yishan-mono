import { Box } from "@mui/material";
import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { retainOpenTabFocus } from "@renderer/app/tabs/tabFocus";
import { WorkspacePanes } from "@renderer/app/tabs/view/WorkspacePanes";
import { useTabShortcuts } from "@renderer/app/tabs/view/useTabShortcuts";
import { QuickOpen } from "@renderer/domains/files";
import { useSelectedWorkspace } from "@renderer/domains/workspace";
import { DARK_SURFACE_COLORS } from "@renderer/ui/theme";
import { useEffect, useMemo } from "react";
import { RightArea } from "../right-pane/RightArea";
import { ErrorPane } from "./ErrorPane";
import { TitleBar } from "./TitleBar";
import { LaunchView } from "./launch/LaunchView";

/** Renders the primary workspace pane with split-pane tabbed content, per-tab views, and pane visibility controls. */
export function MainPane() {
  const { workspaceId: selectedWorkspaceId, workspace: selectedWorkspace } = useSelectedWorkspace();
  const isErrorWorkspace = selectedWorkspace?.state === "error";
  const tabs = tabStore((state) => state.tabs);
  const gitCapable = selectedWorkspace?.kind !== "folder";
  useTabShortcuts();

  useEffect(() => {
    retainOpenTabFocus(new Set(tabs.map((tab) => tab.id)));
  }, [tabs]);

  const workspaceIdsWithTabs = useMemo(() => {
    const ids = new Set<string>();
    for (const tab of tabs) {
      ids.add(tab.workspaceId);
    }
    return ids;
  }, [tabs]);

  const hasSelectedWorkspaceTabs = workspaceIdsWithTabs.has(selectedWorkspaceId);

  return (
    <Box
      data-testid="dashboard-main"
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        bgcolor: (theme) =>
          theme.palette.mode === "dark" ? DARK_SURFACE_COLORS.mainPane : theme.palette.background.default,
      }}
    >
      <TitleBar />
      <Box sx={{ flex: 1, display: "flex", flexDirection: "row", overflow: "hidden" }}>
        {/* Main content area */}
        <Box sx={{ flex: 1, position: "relative", overflow: "hidden", minWidth: 0 }}>
          {isErrorWorkspace && selectedWorkspace ? (
            <ErrorPane key={selectedWorkspace.id} workspace={selectedWorkspace} />
          ) : (
            <>
              {Array.from(workspaceIdsWithTabs).map((wsId) => (
                <Box
                  key={wsId}
                  sx={{
                    position: "absolute",
                    inset: 0,
                    display: wsId === selectedWorkspaceId ? "flex" : "none",
                    flexDirection: "column",
                  }}
                >
                  <WorkspacePanes workspaceId={wsId} />
                </Box>
              ))}
              {!hasSelectedWorkspaceTabs && (
                <Box sx={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>
                  <LaunchView workspaceId={selectedWorkspaceId} />
                </Box>
              )}
            </>
          )}
        </Box>

        <RightArea
          selectedWorkspaceId={selectedWorkspaceId}
          gitCapable={gitCapable}
          isErrorWorkspace={isErrorWorkspace}
        />
      </Box>
      <QuickOpen />
    </Box>
  );
}
