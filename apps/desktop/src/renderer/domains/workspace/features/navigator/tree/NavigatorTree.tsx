import { Box } from "@mui/material";
import { useVirtualizer } from "@tanstack/react-virtual";
import { type KeyboardEvent, useRef } from "react";
import { workspaceStore } from "../../../state/workspaceStore";
import { Row, TREE_ROW_HEIGHT } from "./Row";
import type { OnFold, RenderGitStatus, TreeRow } from "./types";
import { useRowDrag } from "./useRowDrag";

type Props = {
  rows: TreeRow[];
  onFold: OnFold;
  renderGitStatus: RenderGitStatus;
};

/** The virtualized list of project and workspace rows. */
export function NavigatorTree({ rows, onFold, renderGitStatus }: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { dropIndicatorTop, getDragProps } = useRowDrag(rows);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => TREE_ROW_HEIGHT,
    overscan: 16,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const visibleItems =
    virtualItems.length > 0
      ? virtualItems
      : rows.map((_, index) => ({ index, key: index, start: index * TREE_ROW_HEIGHT }));

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    // The rows that stand for a workspace: workspace rows and folder project rows.
    const workspaceRows = rows.flatMap((row) => {
      const workspace = row.kind === "workspace" ? row.workspace : row.project.folderWorkspace;
      return workspace ? [{ row, workspace }] : [];
    });
    if (workspaceRows.length === 0) return;

    event.preventDefault();
    const selectedId = workspaceStore.getState().activeWorkspaceId;
    const selectedIndex = workspaceRows.findIndex(({ workspace }) => workspace.id === selectedId);
    const last = workspaceRows.length - 1;
    const nextIndex =
      event.key === "ArrowUp"
        ? selectedIndex <= 0
          ? last
          : selectedIndex - 1
        : selectedIndex >= last
          ? 0
          : selectedIndex + 1;
    const next = workspaceRows[nextIndex];
    if (!next) return;

    virtualizer.scrollToIndex(rows.indexOf(next.row), { align: "auto" });
    workspaceStore
      .getState()
      .activateWorkspace({ workspaceId: next.workspace.id, projectId: next.workspace.projectId });
  };

  return (
    <Box
      ref={scrollRef}
      role="tree"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 1 }}
    >
      <Box
        sx={{ height: virtualizer.getTotalSize(), width: "100%", position: "relative" }}
        // Clicking a row focuses the tree, so the arrow keys go on from it.
        onClick={() => scrollRef.current?.focus()}
      >
        {visibleItems.map((item) => {
          const row = rows[item.index];
          if (!row) return null;
          return (
            <Box
              key={item.key}
              sx={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${item.start}px)`,
              }}
            >
              <Row row={row} onFold={onFold} dragProps={getDragProps(row)} renderGitStatus={renderGitStatus} />
            </Box>
          );
        })}
        {dropIndicatorTop === null ? null : (
          <Box
            sx={{
              position: "absolute",
              left: 8,
              right: 8,
              top: dropIndicatorTop - 1,
              height: 2,
              borderRadius: 1,
              bgcolor: "primary.main",
              pointerEvents: "none",
              zIndex: 2,
            }}
          />
        )}
      </Box>
    </Box>
  );
}
