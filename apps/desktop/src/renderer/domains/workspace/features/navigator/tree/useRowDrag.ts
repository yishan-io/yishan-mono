import type { DOMAttributes, DragEvent } from "react";
import { useRef, useState } from "react";
import { moveProject } from "../../../commands/projectOrderCommands";
import { reorderWorkspace } from "../../../commands/workspaceCommands";
import { type DropTarget, findDropTarget, getDropIndicatorTop } from "./dropTarget";
import type { TreeRow } from "./types";

/** The drag events of one row. */
export type RowDragProps = Pick<DOMAttributes<HTMLElement>, "onDragStart" | "onDragOver" | "onDrop" | "onDragEnd"> & {
  draggable: boolean;
};

/** Reorders projects and workspaces by dragging their rows. */
export function useRowDrag(rows: TreeRow[]) {
  const draggedRef = useRef<TreeRow | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const handleDragOver = (event: DragEvent<HTMLElement>, row: TreeRow) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const half = event.clientY >= rect.top + rect.height / 2 ? "bottom" : "top";
    const target = draggedRef.current && findDropTarget(draggedRef.current, row, half);
    // Over a row it can't land on, the last target stays.
    if (!target) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    // The browser repeats this event while the pointer rests: keep the state when nothing changed.
    setDropTarget((current) =>
      current?.rowId === target.rowId && current.position === target.position ? current : target,
    );
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    if (!draggedRef.current || !dropTarget) return;
    event.preventDefault();
    event.stopPropagation();

    const targetRow = rows.find((row) => row.id === dropTarget.rowId);
    if (targetRow) moveRow(draggedRef.current, targetRow, dropTarget.position);
    setDropTarget(null);
  };

  const getDragProps = (row: TreeRow): RowDragProps => ({
    draggable: row.kind === "workspace" ? !row.workspace.isLocalFolder : !row.project.isLocalFolderGroup,
    onDragStart: (event) => {
      event.stopPropagation();
      event.dataTransfer.effectAllowed = "move";
      draggedRef.current = row;
      setDropTarget(null);
    },
    onDragOver: (event) => handleDragOver(event, row),
    onDrop: handleDrop,
    onDragEnd: () => {
      draggedRef.current = null;
      setDropTarget(null);
    },
  });

  return { dropIndicatorTop: dropTarget && getDropIndicatorTop(dropTarget, rows), getDragProps };
}

function moveRow(dragged: TreeRow, target: TreeRow, position: DropTarget["position"]): void {
  if (dragged.kind === "workspace" && target.kind === "workspace") {
    void reorderWorkspace({
      draggedWorkspaceId: dragged.workspace.id,
      targetWorkspaceId: target.workspace.id,
      position,
    });
  } else if (dragged.kind === "project" && target.kind === "project") {
    void moveProject(dragged.project.id, target.project.id, position);
  }
}
