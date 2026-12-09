import type { MouseEvent } from "react";
import { workspaceStore } from "../../../state/workspaceStore";
import { hoverWorkspace, unhoverWorkspace } from "../popups/hoveredWorkspaceStore";
import { openPopup } from "../popups/navigatorPopupStore";
import type { OnFold, TreeProject, TreeRow } from "./types";

/** Selects a project row: a folder project opens its one workspace, a git project is selected without one. */
export function selectProjectRow(project: TreeProject): void {
  const { activateProject, activateWorkspace } = workspaceStore.getState();
  if (project.folderWorkspace) activateWorkspace({ workspaceId: project.folderWorkspace.id, projectId: project.id });
  else activateProject({ projectId: project.id });
}

/** What a click, right click and hover on one row do. */
export function getRowHandlers(row: TreeRow, onFold: OnFold) {
  if (row.kind === "workspace") {
    const { activateWorkspace } = workspaceStore.getState();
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

  const { project } = row;
  return {
    onClick: () => {
      selectProjectRow(project);
      onFold(project.id, row.hasChildren && row.isExpanded);
    },
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      selectProjectRow(project);
      openPopup({ kind: "projectMenu", projectId: project.id, anchor: pointerAnchor(event) });
    },
  };
}

function pointerAnchor(event: MouseEvent) {
  return { anchorPosition: { top: event.clientY, left: event.clientX } };
}
