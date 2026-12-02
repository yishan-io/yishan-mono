import { Box, darken } from "@mui/material";
import type { PaneLeaf } from "../../state/split-pane";
import { splitPaneStore } from "../../state/splitPaneStore";
import { SplitDropZone } from "./SplitDropZone";
import { focusPane } from "./paneActions";
import { usePaneContentRef } from "./paneContent";
import { TabBar } from "./tab-bar/TabBar";

type Props = { workspaceId: string; pane: PaneLeaf };

/** One pane: its tab bar, and the box its selected tab shows in. */
export function Pane({ workspaceId, pane }: Props) {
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
        sx={{
          minHeight: 38,
          minWidth: 0,
          px: 1.5,
          position: "relative",
          display: "flex",
          alignItems: "center",
          bgcolor: pane.tabIds.length > 0 ? (theme) => darken(theme.palette.background.default, 0.2) : undefined,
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
        <TabBar workspaceId={workspaceId} pane={pane} focused={isActive} />
      </Box>
      <SplitDropZone workspaceId={workspaceId} paneId={pane.id}>
        <Box ref={contentRef} sx={{ flex: 1, position: "relative", overflow: "hidden", height: "100%" }} />
      </SplitDropZone>
    </Box>
  );
}
