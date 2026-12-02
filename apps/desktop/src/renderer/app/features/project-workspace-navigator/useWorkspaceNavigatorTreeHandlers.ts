import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { useCallback } from "react";
import { parseProjectRowProjectId } from "./workspaceNavigatorOrder";

type UseWorkspaceNavigatorTreeHandlersInput = {
  filteredProjects: Array<{ id: string }>;
  setFoldedProjectIds: (updater: string[] | ((prev: string[]) => string[])) => void;
  moveProject: (draggedId: string, targetId: string, position: "before" | "after") => void;
  activateProject: (input: { projectId: string; workspaceId?: string }) => void;
  activateWorkspace: (input: { workspaceId: string; projectId?: string }) => void;
  reorderWorkspace: (input: {
    draggedWorkspaceId: string;
    targetWorkspaceId: string;
    position: "before" | "after";
  }) => void;

  closeWorkspaceMenus: () => void;
  closeProjectContextMenu: () => void;
  closeAllContextMenus: () => void;
  openProjectContextMenu: (input: { repoId: string; mouseX: number; mouseY: number }) => void;
  openWorkspaceContextMenu: (input: { repoId: string; workspaceId: string; mouseX: number; mouseY: number }) => void;
  setProjectActionsAnchorEl: (value: HTMLElement | null) => void;
  setProjectActionsProjectId: (value: string) => void;
  handleOpenCreateWorkspace: (projectId: string) => void;
  handleWorkspaceInfoMouseEnter: (workspaceId: string, anchorEl: HTMLElement) => void;
  handleWorkspaceInfoMouseLeave: () => void;
  handleRequestWorkspaceDeletion: (projectId: string, workspaceId: string) => void;
};

export function useWorkspaceNavigatorTreeHandlers(input: UseWorkspaceNavigatorTreeHandlersInput) {
  const {
    filteredProjects,
    setFoldedProjectIds,
    moveProject,
    activateProject,
    activateWorkspace,
    reorderWorkspace,
    closeWorkspaceMenus,
    closeProjectContextMenu,
    closeAllContextMenus,
    openProjectContextMenu,
    openWorkspaceContextMenu,
    setProjectActionsAnchorEl,
    setProjectActionsProjectId,
    handleOpenCreateWorkspace,
    handleWorkspaceInfoMouseEnter,
    handleWorkspaceInfoMouseLeave,
    handleRequestWorkspaceDeletion,
  } = input;

  const onExpandedItemsChange = useCallback(
    (items: string[]) => {
      const expandedProjectIds = new Set(
        items.filter((item) => item.startsWith("project:")).map((item) => item.replace(/^project:/, "")),
      );
      const nextFoldedProjectIds = filteredProjects
        .map((project) => project.id)
        .filter((projectId) => !expandedProjectIds.has(projectId));
      // The synthetic "Local Folders" group is not in filteredProjects, so the
      // sentinel id must be folded/unfolded explicitly to persist its state.
      if (!expandedProjectIds.has(LOCAL_FOLDER_PROJECT_ID)) {
        nextFoldedProjectIds.push(LOCAL_FOLDER_PROJECT_ID);
      }
      setFoldedProjectIds(nextFoldedProjectIds);
    },
    [filteredProjects, setFoldedProjectIds],
  );

  const onSelectProject = useCallback(
    (projectId: string) => {
      activateProject({ projectId });
      setFoldedProjectIds((current) => current.filter((item) => item !== projectId));
    },
    [setFoldedProjectIds, activateProject],
  );

  const onSelectWorkspace = useCallback(
    (workspaceId: string, projectId: string) => {
      activateWorkspace({ workspaceId, projectId });
      setFoldedProjectIds((current) => current.filter((item) => item !== projectId));
    },
    [setFoldedProjectIds, activateWorkspace],
  );

  const onProjectContextMenu = useCallback(
    (event: React.MouseEvent, projectId: string) => {
      event.preventDefault();
      event.stopPropagation();
      closeWorkspaceMenus();
      activateProject({ projectId });
      openProjectContextMenu({ repoId: projectId, mouseX: event.clientX, mouseY: event.clientY });
    },
    [closeWorkspaceMenus, openProjectContextMenu, activateProject],
  );

  const onProjectActionsClick = useCallback(
    (event: React.MouseEvent<HTMLElement>, projectId: string) => {
      closeAllContextMenus();
      activateProject({ projectId });
      setProjectActionsAnchorEl(event.currentTarget);
      setProjectActionsProjectId(projectId);
    },
    [closeAllContextMenus, setProjectActionsAnchorEl, setProjectActionsProjectId, activateProject],
  );

  const onProjectCreateWorkspaceClick = useCallback(
    (event: React.MouseEvent, projectId: string) => {
      event.preventDefault();
      event.stopPropagation();
      closeAllContextMenus();
      activateProject({ projectId });
      handleOpenCreateWorkspace(projectId);
    },
    [closeAllContextMenus, handleOpenCreateWorkspace, activateProject],
  );

  const onWorkspaceContextMenu = useCallback(
    (event: React.MouseEvent, workspaceId: string, projectId: string) => {
      event.preventDefault();
      event.stopPropagation();
      closeProjectContextMenu();
      closeWorkspaceMenus();
      activateWorkspace({ workspaceId, projectId });
      openWorkspaceContextMenu({ repoId: projectId, workspaceId, mouseX: event.clientX, mouseY: event.clientY });
    },
    [closeProjectContextMenu, closeWorkspaceMenus, openWorkspaceContextMenu, activateWorkspace],
  );

  const onWorkspaceMouseEnter = useCallback(
    (event: React.MouseEvent<HTMLElement>, workspaceId: string) => {
      handleWorkspaceInfoMouseEnter(workspaceId, event.currentTarget);
    },
    [handleWorkspaceInfoMouseEnter],
  );

  const onRowReorder = useCallback(
    ({
      draggedRowId,
      targetRowId,
      rowKind,
      position,
    }: {
      draggedRowId: string;
      targetRowId: string;
      rowKind: "workspace" | "project";
      position: "before" | "after";
    }) => {
      if (rowKind === "workspace") {
        reorderWorkspace({
          draggedWorkspaceId: draggedRowId.replace(/^workspace:/, ""),
          targetWorkspaceId: targetRowId.replace(/^workspace:/, ""),
          position,
        });
        return;
      }
      moveProject(parseProjectRowProjectId(draggedRowId), parseProjectRowProjectId(targetRowId), position);
    },
    [moveProject, reorderWorkspace],
  );

  return {
    onExpandedItemsChange,
    onSelectProject,
    onSelectWorkspace,
    onProjectContextMenu,
    onProjectActionsClick,
    onProjectCreateWorkspaceClick,
    onWorkspaceContextMenu,
    onWorkspaceMouseEnter,
    onWorkspaceMouseLeave: handleWorkspaceInfoMouseLeave,
    onWorkspaceRequestDelete: (workspaceId: string, projectId: string) => {
      handleRequestWorkspaceDeletion(projectId, workspaceId);
    },
    onRowReorder,
  };
}
