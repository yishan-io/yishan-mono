import { Box } from "@mui/material";
import { PANE_HEADER_MIN_HEIGHT } from "@renderer/ui/common/PaneHeader";
import { RightPaneToggle } from "../../features/shell/right-pane/RightPaneToggle";
import { focusPane } from "../paneActions";
import type { PaneLeaf } from "../state/split-pane";
import { splitPaneStore } from "../state/splitPaneStore";
import type { PaneEdges } from "./PaneTree";
import { usePaneContentRef } from "./paneContent";
import { SplitDropZone } from "./SplitDropZone";
import { TabBar } from "./tab-bar/TabBar";
import { WindowLead } from "./WindowLead";

type Props = { workspaceId: string; pane: PaneLeaf; edges: PaneEdges };

/** Its tabs, buttons and other controls take clicks; the rest of a top tab row drags the window. */
const TOP_ROW_CONTROLS_SX = {
  "& button, & a, & [draggable='true'], & [role='button']": { WebkitAppRegion: "no-drag" },
} as const;

/**
 * One pane: its tab bar, and the box its selected tab shows in. With no title bar, a pane at the top
 * of the window drags it by its tab row, and the top-left one leads the row while the sidebar is hidden.
 */
export function Pane({ workspaceId, pane, edges }: Props) {
  const isActive = splitPaneStore((state) => state.layoutByWorkspaceId[workspaceId]?.activePaneId === pane.id);
  const contentRef = usePaneContentRef(pane.id);

  return (
    <Box
      data-testid={`split-pane-${pane.id}`}
      onClick={() => {
        if (!isActive) focusPane(workspaceId, pane.id);
      }}
      sx={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden", position: "relative" }}
    >
      <Box
        className={edges.top ? "electron-webkit-app-region-drag" : undefined}
        sx={{
          ...(edges.top ? TOP_ROW_CONTROLS_SX : {}),
          minHeight: PANE_HEADER_MIN_HEIGHT,
          minWidth: 0,
          px: 1.5,
          position: "relative",
          display: "flex",
          alignItems: "center",
          "&::after": {
            content: '""',
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "1px",
            bgcolor: "divider",
            zIndex: 0,
          },
        }}
      >
        {edges.top && edges.left ? <WindowLead /> : null}
        <TabBar workspaceId={workspaceId} pane={pane} focused={isActive} />
        {edges.top && edges.right ? <RightPaneToggle /> : null}
      </Box>
      <SplitDropZone workspaceId={workspaceId} paneId={pane.id}>
        <Box ref={contentRef} sx={{ flex: 1, position: "relative", overflow: "hidden", height: "100%" }} />
      </SplitDropZone>
    </Box>
  );
}
