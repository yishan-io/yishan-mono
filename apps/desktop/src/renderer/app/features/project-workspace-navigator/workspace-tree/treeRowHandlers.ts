import { workspaceSelectionStore } from "@renderer/domains/workspace";
import type { MouseEvent } from "react";
import { hoverWorkspace, openNavigatorOverlay, unhoverWorkspace } from "../navigatorOverlayStore";
import type { OnFold, TreeRow } from "./types";

/** What a click, right click and hover on one row do. */
export function getTreeRowHandlers(row: TreeRow, onFold: OnFold) {
  const { activateProject, activateWorkspace } = workspaceSelectionStore.getState();

  if (row.kind === "workspace") {
    const { id: workspaceId, projectId } = row.workspace;
    return {
      onClick: () => activateWorkspace({ workspaceId, projectId }),
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        activateWorkspace({ workspaceId, projectId });
        openNavigatorOverlay({ kind: "workspaceMenu", workspaceId, anchor: pointerAnchor(event) });
      },
      onMouseEnter: (event: MouseEvent<HTMLElement>) => hoverWorkspace(workspaceId, event.currentTarget),
      onMouseLeave: unhoverWorkspace,
    };
  }

  const projectId = row.project.id;
  if (row.project.isLocalFolderGroup) {
    // The group is synthetic: it folds, but can never be selected.
    return { onClick: () => onFold(projectId, row.isExpanded) };
  }
  return {
    onClick: () => {
      activateProject({ projectId });
      onFold(projectId, row.hasChildren && row.isExpanded);
    },
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      activateProject({ projectId });
      openNavigatorOverlay({ kind: "projectMenu", projectId, anchor: pointerAnchor(event) });
    },
  };
}

function pointerAnchor(event: MouseEvent) {
  return { anchorPosition: { top: event.clientY, left: event.clientX } };
}
