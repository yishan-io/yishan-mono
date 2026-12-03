import type { MouseEvent } from "react";
import { workspaceSelectionStore } from "../../../state/workspaceSelectionStore";
import { hoverWorkspace, unhoverWorkspace } from "../popups/hoveredWorkspaceStore";
import { openPopup } from "../popups/navigatorPopupStore";
import type { OnFold, TreeRow } from "./types";

/** What a click, right click and hover on one row do. */
export function getRowHandlers(row: TreeRow, onFold: OnFold) {
  const { activateProject, activateWorkspace } = workspaceSelectionStore.getState();

  if (row.kind === "workspace") {
    const { id: workspaceId, projectId } = row.workspace;
    return {
      onClick: () => activateWorkspace({ workspaceId, projectId }),
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        activateWorkspace({ workspaceId, projectId });
        openPopup({ kind: "workspaceMenu", workspaceId, anchor: pointerAnchor(event) });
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
      openPopup({ kind: "projectMenu", projectId, anchor: pointerAnchor(event) });
    },
  };
}

function pointerAnchor(event: MouseEvent) {
  return { anchorPosition: { top: event.clientY, left: event.clientX } };
}
