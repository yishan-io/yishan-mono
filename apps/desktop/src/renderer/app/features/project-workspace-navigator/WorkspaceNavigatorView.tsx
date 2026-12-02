import { Box } from "@mui/material";
import { deleteProject, moveProject, useProjectDeletionFlow, useProjects } from "@renderer/domains/workspace";

import { useWorkspaces, workspaceSelectionStore } from "@renderer/domains/workspace";
import { useWorkspaceDeletionFlow } from "@renderer/domains/workspace";
import { useWorkspaceInfoHover } from "@renderer/domains/workspace";
import { closeWorkspace, reorderWorkspace } from "@renderer/domains/workspace";
import { subscribeOpenCreateWorkspaceDialog } from "@renderer/domains/workspace";
import { useContextMenuState } from "@renderer/hooks/useContextMenuState";
import { useSuppressNativeContextMenuWhileOpen } from "@renderer/hooks/useSuppressNativeContextMenuWhileOpen";
import { getRendererPlatform } from "@renderer/platform/platform";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { appHotkeys } from "../../../shortcuts/appHotkeys";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { ProjectListMenus } from "./ProjectListMenus";
import { useMarkFocusedWorkspaceNotificationsRead } from "./useMarkFocusedWorkspaceNotificationsRead";
import { useWorkspaceExternalAppMenu } from "./useWorkspaceExternalAppMenu";
import { useWorkspaceNavigatorDialogState } from "./useWorkspaceNavigatorDialogState";
import { useWorkspaceNavigatorFoldState } from "./useWorkspaceNavigatorFoldState";
import { useWorkspaceNavigatorTreeData } from "./useWorkspaceNavigatorTreeData";
import { useWorkspaceNavigatorTreeHandlers } from "./useWorkspaceNavigatorTreeHandlers";
import { useWorkspaceRootOpeners } from "./useWorkspaceRootOpeners";
import { WorkspaceTree } from "./workspace-tree";

/**
 * Cross-Domain workspace navigator: renders project rows and nested workspace
 * rows with per-project fold controls, composed from Domain public APIs.
 *
 * Owned by the App (desktop7 Phase 24); Project keeps its list rules and
 * state, Workspace keeps workspace lifecycle and presentation.
 */
export function WorkspaceNavigatorView() {
  const { t } = useTranslation();
  const projects = useProjects();
  const workspaces = useWorkspaces() ?? [];
  const selectedProjectId = workspaceSelectionStore((state) => state.activeProjectId);
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const workspaceListRef = useRef<HTMLDivElement | null>(null);
  // Closes the selected workspace only while focus is in the list, so the key means "this one".
  useHotkey(
    appHotkeys["close-selected-workspace"],
    () => void closeWorkspace(workspaceSelectionStore.getState().activeWorkspaceId),
    { target: workspaceListRef, ignoreInputs: true, enabled: Boolean(selectedWorkspaceId) },
  );
  const {
    menu: projectContextMenu,
    openMenu: openProjectContextMenu,
    closeMenu: closeProjectContextMenu,
    isOpen: isProjectContextMenuOpen,
  } = useContextMenuState<{
    repoId: string;
    mouseX: number;
    mouseY: number;
  }>();
  const {
    menu: workspaceContextMenu,
    openMenu: openWorkspaceContextMenu,
    closeMenu: closeWorkspaceContextMenu,
    isOpen: isWorkspaceContextMenuOpen,
  } = useContextMenuState<{
    repoId: string;
    workspaceId: string;
    mouseX: number;
    mouseY: number;
  }>();
  const {
    isCreateWorkspaceOpen,
    createWorkspaceProjectId,
    renameWorkspaceContext,
    isProjectConfigOpen,
    projectConfigProjectId,
    setIsCreateWorkspaceOpen,
    setCreateWorkspaceProjectId,
    setRenameWorkspaceContext,
    setIsProjectConfigOpen,
    setProjectConfigProjectId,
    handleOpenCreateWorkspace,
    handleOpenProjectConfig,
  } = useWorkspaceNavigatorDialogState();
  const {
    pendingWorkspaceDeletion,
    isDeletingWorkspace,
    setPendingWorkspaceDeletion,
    handleRequestWorkspaceDeletion,
    handleCancelWorkspaceDeletion,
    handleConfirmWorkspaceDeletion,
  } = useWorkspaceDeletionFlow({
    workspaces,
    closeWorkspace,
  });
  const {
    pendingProjectDeletion,
    isDeletingProject,
    projectDeletionError,
    handleRequestProjectDeletion,
    handleCancelProjectDeletion,
    handleConfirmProjectDeletion,
  } = useProjectDeletionFlow({
    projects,
    deleteProject,
  });
  const [projectActionsAnchorEl, setProjectActionsAnchorEl] = useState<HTMLElement | null>(null);
  const [projectActionsProjectId, setProjectActionsProjectId] = useState("");

  const { foldedProjectIds, setFoldedProjectIds, toggleProjectFold } = useWorkspaceNavigatorFoldState();

  const {
    filteredProjects,
    treeProjects,
    treeWorkspaces,
    expandedTreeItems,
    displayWorkspaceIdByProjectId,
    workspaceByProjectId,
  } = useWorkspaceNavigatorTreeData({ foldedProjectIds });

  const {
    canOpenWorkspaceInExternalApp,
    externalAppMenuEntries,
    lastUsedWorkspaceExternalAppPreset,
    openWorkspaceInLastUsedExternalAppActionLabel,
    openWorkspaceInFileManagerActionLabel,
  } = useWorkspaceExternalAppMenu();

  useMarkFocusedWorkspaceNotificationsRead(selectedWorkspaceId);
  const rendererPlatform = getRendererPlatform();
  const createWorkspaceShortcutLabel = getShortcutDisplayLabelById("create-workspace", rendererPlatform);
  const createWorkspaceTooltipLabel = createWorkspaceShortcutLabel
    ? t("layout.toggleWithShortcut", {
        label: t("workspace.actions.add"),
        shortcut: createWorkspaceShortcutLabel,
      })
    : t("workspace.actions.add");

  /** Closes workspace context menu and nested submenu layers together. */
  const closeWorkspaceMenus = () => {
    closeWorkspaceContextMenu();
  };

  /** Closes all left-pane context menus and nested submenus together. */
  const closeAllContextMenus = () => {
    closeProjectContextMenu();
    closeWorkspaceMenus();
    setProjectActionsAnchorEl(null);
    setProjectActionsProjectId("");
  };

  const {
    workspaceInfoAnchorEl,
    hoveredWorkspace,
    isHoveredWorkspacePrimary,
    isWorkspaceInfoOpen,
    handleWorkspaceInfoMouseEnter,
    handleWorkspaceInfoMouseLeave,
    handleWorkspaceInfoPopoverMouseEnter,
    handleWorkspaceInfoPopoverMouseLeave,
  } = useWorkspaceInfoHover({
    workspaces,
    displayWorkspaceIdByProjectId,
  });

  useEffect(() => {
    return subscribeOpenCreateWorkspaceDialog(({ projectId }) => {
      handleOpenCreateWorkspace(projectId);
    });
  }, [handleOpenCreateWorkspace]);

  useSuppressNativeContextMenuWhileOpen(isProjectContextMenuOpen || isWorkspaceContextMenuOpen);

  const { handleOpenWorkspaceInExternalApp, handleOpenWorkspaceInFileManager, handleDeleteLocalFolder } =
    useWorkspaceRootOpeners({ contextWorkspaceId: workspaceContextMenu?.workspaceId, closeWorkspaceMenus });
  const projectContextMenuAnchorPosition = useMemo(
    () =>
      projectContextMenu
        ? {
            top: projectContextMenu.mouseY,
            left: projectContextMenu.mouseX,
          }
        : undefined,
    [projectContextMenu],
  );
  const workspaceContextMenuAnchorPosition = useMemo(
    () =>
      workspaceContextMenu
        ? {
            top: workspaceContextMenu.mouseY,
            left: workspaceContextMenu.mouseX,
          }
        : undefined,
    [workspaceContextMenu],
  );
  const treeHandlers = useWorkspaceNavigatorTreeHandlers({
    filteredProjects,
    setFoldedProjectIds,
    moveProject,
    activateProject: workspaceSelectionStore.getState().activateProject,
    activateWorkspace: workspaceSelectionStore.getState().activateWorkspace,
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
  });

  return (
    <>
      <Box ref={workspaceListRef} data-testid="repo-workspace-list" sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <WorkspaceTree
          projects={treeProjects}
          workspaces={treeWorkspaces}
          selectedProjectId={selectedProjectId}
          selectedWorkspaceId={selectedWorkspaceId}
          expandedItems={expandedTreeItems}
          onExpandedItemsChange={treeHandlers.onExpandedItemsChange}
          deleteWorkspaceLabel={t("workspace.actions.delete")}
          createWorkspaceTooltipLabel={createWorkspaceTooltipLabel}
          onSelectProject={treeHandlers.onSelectProject}
          onSelectWorkspace={treeHandlers.onSelectWorkspace}
          onProjectContextMenu={treeHandlers.onProjectContextMenu}
          onProjectActionsClick={treeHandlers.onProjectActionsClick}
          onProjectCreateWorkspaceClick={treeHandlers.onProjectCreateWorkspaceClick}
          onWorkspaceContextMenu={treeHandlers.onWorkspaceContextMenu}
          onWorkspaceMouseEnter={treeHandlers.onWorkspaceMouseEnter}
          onWorkspaceMouseLeave={treeHandlers.onWorkspaceMouseLeave}
          onWorkspaceRequestDelete={treeHandlers.onWorkspaceRequestDelete}
          onRowReorder={treeHandlers.onRowReorder}
          localFolderGroupLabel={t("project.list.localFolders")}
        />
      </Box>
      <ProjectListMenus
        t={t}
        projectContextMenu={projectContextMenu}
        workspaceContextMenu={workspaceContextMenu}
        workspaces={workspaces}
        displayWorkspaceIdByProjectId={displayWorkspaceIdByProjectId}
        canOpenWorkspaceInExternalApp={canOpenWorkspaceInExternalApp}
        externalAppMenuEntries={externalAppMenuEntries}
        lastUsedWorkspaceExternalAppPreset={lastUsedWorkspaceExternalAppPreset}
        openWorkspaceInLastUsedExternalAppActionLabel={openWorkspaceInLastUsedExternalAppActionLabel}
        openWorkspaceInFileManagerActionLabel={openWorkspaceInFileManagerActionLabel}
        closeAllContextMenus={closeAllContextMenus}
        closeWorkspaceMenus={closeWorkspaceMenus}
        closeProjectContextMenu={closeProjectContextMenu}
        handleOpenProjectConfig={handleOpenProjectConfig}
        handleRequestProjectDeletion={handleRequestProjectDeletion}
        handleRequestWorkspaceDeletion={handleRequestWorkspaceDeletion}
        handleDeleteLocalFolder={handleDeleteLocalFolder}
        handleOpenWorkspaceInExternalApp={handleOpenWorkspaceInExternalApp}
        handleOpenWorkspaceInFileManager={handleOpenWorkspaceInFileManager}
        setRenameWorkspaceContext={setRenameWorkspaceContext}
        projectActionsAnchorEl={projectActionsAnchorEl}
        setProjectActionsAnchorEl={setProjectActionsAnchorEl}
        projectActionsProjectId={projectActionsProjectId}
        setProjectActionsProjectId={setProjectActionsProjectId}
        projectContextMenuAnchorPosition={projectContextMenuAnchorPosition}
        workspaceContextMenuAnchorPosition={workspaceContextMenuAnchorPosition}
        isCreateWorkspaceOpen={isCreateWorkspaceOpen}
        createWorkspaceProjectId={createWorkspaceProjectId}
        setIsCreateWorkspaceOpen={setIsCreateWorkspaceOpen}
        setCreateWorkspaceProjectId={setCreateWorkspaceProjectId}
        renameWorkspaceContext={renameWorkspaceContext}
        isProjectConfigOpen={isProjectConfigOpen}
        projectConfigProjectId={projectConfigProjectId}
        setIsProjectConfigOpen={setIsProjectConfigOpen}
        setProjectConfigProjectId={setProjectConfigProjectId}
        pendingWorkspaceDeletion={pendingWorkspaceDeletion}
        isDeletingWorkspace={isDeletingWorkspace}
        handleCancelWorkspaceDeletion={handleCancelWorkspaceDeletion}
        handleConfirmWorkspaceDeletion={handleConfirmWorkspaceDeletion}
        setPendingWorkspaceDeletion={setPendingWorkspaceDeletion}
        pendingProjectDeletion={pendingProjectDeletion}
        isDeletingProject={isDeletingProject}
        projectDeletionError={projectDeletionError}
        handleCancelProjectDeletion={handleCancelProjectDeletion}
        handleConfirmProjectDeletion={handleConfirmProjectDeletion}
        isWorkspaceInfoOpen={isWorkspaceInfoOpen}
        workspaceInfoAnchorEl={workspaceInfoAnchorEl}
        hoveredWorkspace={hoveredWorkspace}
        isHoveredWorkspacePrimary={isHoveredWorkspacePrimary}
        handleWorkspaceInfoPopoverMouseEnter={handleWorkspaceInfoPopoverMouseEnter}
        handleWorkspaceInfoPopoverMouseLeave={handleWorkspaceInfoPopoverMouseLeave}
      />
    </>
  );
}
