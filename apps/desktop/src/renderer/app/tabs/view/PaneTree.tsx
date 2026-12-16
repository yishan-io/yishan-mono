import { Box } from "@mui/material";
import { ColumnSeparator } from "@renderer/ui/common/ColumnSeparator";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { PaneBranch, SplitPaneNode } from "../state/split-pane";
import { splitPaneStore } from "../state/splitPaneStore";
import { Pane } from "./Pane";

/**
 * Which window edges a pane touches: the top row drags the window, the top-left pane leads it and the
 * top-right one ends it with the right pane's toggle.
 */
export type PaneEdges = { top: boolean; left: boolean; right: boolean };

const WINDOW_EDGES: PaneEdges = { top: true, left: true, right: true };

type Props = { workspaceId: string; node: SplitPaneNode; edges?: PaneEdges };

function Branch({ workspaceId, branch, edges }: { workspaceId: string; branch: PaneBranch; edges: PaneEdges }) {
  const { t } = useTranslation();
  const isVertical = branch.direction === "vertical";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ startPos: number; startRatio: number } | null>(null);

  const handleResizeStart = useCallback(
    (clientPos: number) => {
      dragStartRef.current = { startPos: clientPos, startRatio: branch.ratio };
    },
    [branch.ratio],
  );

  const handleResizeMove = useCallback(
    (clientPos: number) => {
      const container = containerRef.current;
      const dragStart = dragStartRef.current;
      if (!container || !dragStart) return;

      const rect = container.getBoundingClientRect();
      const totalSize = isVertical ? rect.height : rect.width;
      if (totalSize <= 0) return;

      const delta = clientPos - dragStart.startPos;
      const ratioDelta = delta / totalSize;
      const nextRatio = Math.max(0.1, Math.min(0.9, dragStart.startRatio + ratioDelta));
      splitPaneStore.getState().updateSplitRatio(workspaceId, branch.id, nextRatio);
    },
    [workspaceId, branch.id, isVertical],
  );

  const handleResizeEnd = useCallback(() => {
    dragStartRef.current = null;
  }, []);

  const firstSize = `${branch.ratio * 100}%`;
  const secondSize = `${(1 - branch.ratio) * 100}%`;

  return (
    <Box
      ref={containerRef}
      data-testid={`split-branch-${branch.id}`}
      sx={{
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        width: "100%",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <Box sx={{ [isVertical ? "height" : "width"]: firstSize, minWidth: 0, minHeight: 0, overflow: "hidden" }}>
        <PaneTree
          workspaceId={workspaceId}
          node={branch.first}
          edges={isVertical ? edges : { ...edges, right: false }}
        />
      </Box>
      <ColumnSeparator
        orientation={isVertical ? "vertical" : "horizontal"}
        ariaLabel={t("tabs.split.resize")}
        onResizeStart={handleResizeStart}
        onResizeMove={handleResizeMove}
        onResizeEnd={handleResizeEnd}
      />
      <Box sx={{ [isVertical ? "height" : "width"]: secondSize, minWidth: 0, minHeight: 0, overflow: "hidden" }}>
        <PaneTree
          workspaceId={workspaceId}
          node={branch.second}
          edges={isVertical ? { ...edges, top: false } : { ...edges, left: false }}
        />
      </Box>
    </Box>
  );
}

/** The panes of one workspace layout, with separators between split branches. */
export function PaneTree({ workspaceId, node, edges = WINDOW_EDGES }: Props) {
  return node.kind === "leaf" ? (
    <Pane key={node.id} workspaceId={workspaceId} pane={node} edges={edges} />
  ) : (
    <Branch workspaceId={workspaceId} branch={node} edges={edges} />
  );
}
