import { TREE_ROW_HEIGHT } from "./Row";
import type { TreeRow } from "./types";

/** Where the dragged row lands: next to one of its siblings. */
export type DropTarget = { rowId: string; position: "before" | "after" };

/** Finds where a row lands when it is dragged over another; null when it can't. */
export function findDropTarget(dragged: TreeRow, hovered: TreeRow, hoveredHalf: "top" | "bottom"): DropTarget | null {
  if (hovered.id === dragged.id) return null;

  if (hovered.kind === dragged.kind && hovered.parentId === dragged.parentId) {
    return { rowId: hovered.id, position: hoveredHalf === "top" ? "before" : "after" };
  }

  // A project dragged over another project's workspace lands after that project.
  if (dragged.kind === "project" && hovered.parentId && hovered.parentId !== dragged.id) {
    return { rowId: hovered.parentId, position: "after" };
  }

  return null;
}

/** The y position of the drop line; after a project it goes below the project's workspaces. */
export function getDropIndicatorTop(target: DropTarget, rows: TreeRow[]): number | null {
  const index = rows.findIndex((row) => row.id === target.rowId);
  if (index < 0) return null;
  if (target.position === "before") return index * TREE_ROW_HEIGHT;

  const childCount = rows.filter((row) => row.parentId === target.rowId).length;
  return (index + childCount + 1) * TREE_ROW_HEIGHT;
}
