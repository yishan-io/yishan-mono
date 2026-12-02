import { Box } from "@mui/material";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { useShallow } from "zustand/react/shallow";
import { selectLayoutByWorkspaceId } from "../../state/paneSelectors";
import { splitPaneStore } from "../../state/splitPaneStore";
import { tabStore } from "../../state/tabStore";
import { PaneTree } from "./PaneTree";
import { TabSurfaces } from "./TabSurfaces";
import { PaneContentProvider } from "./paneContent";
import { usePaneSync } from "./usePaneSync";
import { usePlacements } from "./usePlacements";

/**
 * The panes of one workspace. Each workspace keeps its own instance mounted while it is hidden, so
 * terminals and editors keep their state.
 */
export function WorkspacePanes({ workspaceId }: { workspaceId: string }) {
  const isActive = workspaceSelectionStore((state) => state.activeWorkspaceId === workspaceId);
  const tabs = tabStore(useShallow((state) => state.tabs.filter((tab) => tab.workspaceId === workspaceId)));
  const layout = splitPaneStore((state) => selectLayoutByWorkspaceId(state, workspaceId));
  const { placements, registerContent } = usePlacements(layout);
  usePaneSync(workspaceId, isActive, tabs);

  if (!layout) return null;

  return (
    <Box sx={{ position: "relative", height: "100%" }}>
      <PaneContentProvider value={registerContent}>
        <Box sx={{ width: "100%", height: "100%", overflow: "hidden" }}>
          <PaneTree workspaceId={workspaceId} node={layout.root} />
        </Box>
      </PaneContentProvider>
      <TabSurfaces tabs={tabs} placements={placements} isActive={isActive} />
    </Box>
  );
}
