import { moveProject, reorderWorkspace } from "@renderer/domains/workspace";
import type { DOMAttributes, DragEvent } from "react";
import { useMemo, useRef, useState } from "react";
import type { TreeRow } from "./types";
import { findValidDropTarget, getDropIndicatorTop } from "./workspaceTreeDragAndDrop";

/** The drag events of one row. */
export type TreeRowDragProps = Pick<
  DOMAttributes<HTMLElement>,
  "onDragStart" | "onDragOver" | "onDrop" | "onDragEnd"
> & { draggable: boolean };

/** Manage row drag-and-drop state for the workspace tree. */
export function useWorkspaceTreeDragAndDrop(visibleRows: TreeRow[]) {
  const rowById = useMemo(() => new Map(visibleRows.map((row) => [row.id, row])), [visibleRows]);
  const draggedRowIdRef = useRef("");
  const draggedRowKindRef = useRef<TreeRow["kind"] | null>(null);
  const draggedParentIdRef = useRef<string | null>(null);
  const dropTargetRowIdRef = useRef("");
  const [draggedRowId, setDraggedRowId] = useState("");
  const [dropTargetRowId, setDropTargetRowId] = useState("");
  const [dropTargetPosition, setDropTargetPosition] = useState<"before" | "after">("before");

  const resetDragState = () => {
    draggedRowIdRef.current = "";
    draggedRowKindRef.current = null;
    draggedParentIdRef.current = null;
    dropTargetRowIdRef.current = "";
    setDraggedRowId("");
    setDropTargetRowId("");
    setDropTargetPosition("before");
  };

  const dropIndicatorTop = useMemo(
    () =>
      getDropIndicatorTop({
        draggedRowId,
        dropTargetPosition,
        dropTargetRowId,
        visibleRows,
      }),
    [draggedRowId, dropTargetPosition, dropTargetRowId, visibleRows],
  );

  const handleDragStart = (row: TreeRow) => {
    draggedRowIdRef.current = row.id;
    draggedRowKindRef.current = row.kind;
    draggedParentIdRef.current = row.parentId;
    setDraggedRowId(row.id);
    setDropTargetRowId("");
    setDropTargetPosition("before");
  };

  const handleDragOver = (event: DragEvent<HTMLElement>, row: TreeRow) => {
    const found = findValidDropTarget({
      hoveredRow: row,
      draggedRowId: draggedRowIdRef.current,
      draggedRowKind: draggedRowKindRef.current,
      draggedParentId: draggedParentIdRef.current,
      rowById,
    });
    if (!found) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    const rect = event.currentTarget.getBoundingClientRect();
    const nextPosition = found.isDescendant
      ? "after"
      : event.clientY >= rect.top + rect.height / 2
        ? "after"
        : "before";

    dropTargetRowIdRef.current = found.targetRow.id;
    setDropTargetRowId(found.targetRow.id);
    setDropTargetPosition(nextPosition);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    const activeDraggedRowId = draggedRowIdRef.current;
    const activeDraggedRowKind = draggedRowKindRef.current;
    const targetRowId = dropTargetRowIdRef.current;
    if (!activeDraggedRowId || !activeDraggedRowKind || !targetRowId || activeDraggedRowId === targetRowId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const targetRow = rowById.get(targetRowId);
    if (!targetRow) {
      return;
    }

    reorderRow(activeDraggedRowId, targetRow, dropTargetPosition);

    setDropTargetRowId("");
    setDropTargetPosition("before");
  };

  const getDragProps = (row: TreeRow): TreeRowDragProps => ({
    draggable: row.kind === "workspace" ? !row.workspace.isLocalFolder : !row.project.isLocalFolderGroup,
    onDragStart: (event) => {
      event.stopPropagation();
      event.dataTransfer.effectAllowed = "move";
      handleDragStart(row);
    },
    onDragOver: (event) => handleDragOver(event, row),
    onDrop: handleDrop,
    onDragEnd: resetDragState,
  });

  return { dropIndicatorTop, getDragProps };
}

function reorderRow(draggedRowId: string, target: TreeRow, position: "before" | "after"): void {
  if (target.kind === "workspace") {
    void reorderWorkspace({
      draggedWorkspaceId: draggedRowId.replace(/^workspace:/, ""),
      targetWorkspaceId: target.workspace.id,
      position,
    });
    return;
  }
  void moveProject(draggedRowId.replace(/^project:/, ""), target.project.id, position);
}
