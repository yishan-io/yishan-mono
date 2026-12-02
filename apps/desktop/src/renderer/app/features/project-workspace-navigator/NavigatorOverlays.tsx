import { TaskRunSection } from "@renderer/domains/agent";
import { WorkspaceGitInfo } from "@renderer/domains/git";
import {
  CreateWorkspaceDialogView,
  DeleteProjectDialog,
  DeleteWorkspaceDialog,
  ProjectConfigDialogView,
  RenameWorkspaceDialogView,
  WorkspaceInfoPopperView,
  subscribeOpenCreateWorkspaceDialog,
  useWorkspaces,
} from "@renderer/domains/workspace";
import { useEffect } from "react";
import { ProjectMenu } from "./ProjectMenu";
import { WorkspaceMenu } from "./WorkspaceMenu";
import { isLocalCheckout } from "./isLocalCheckout";
import {
  closeNavigatorOverlay,
  keepWorkspaceHovered,
  navigatorOverlayStore,
  openCreateWorkspace,
  resetNavigatorOverlays,
  unhoverWorkspace,
  useNavigatorOverlay,
} from "./navigatorOverlayStore";

/** The menus, dialogs and info popper the navigator's rows open. */
export function NavigatorOverlays() {
  const projectConfig = useNavigatorOverlay("projectConfig");
  const deleteProject = useNavigatorOverlay("deleteProject");
  const createWorkspace = useNavigatorOverlay("createWorkspace");
  const renameWorkspace = useNavigatorOverlay("renameWorkspace");
  const deleteWorkspace = useNavigatorOverlay("deleteWorkspace");

  useEffect(() => subscribeOpenCreateWorkspaceDialog(({ projectId }) => openCreateWorkspace(projectId)), []);

  useEffect(() => resetNavigatorOverlays, []);

  return (
    <>
      <ProjectMenu />
      <WorkspaceMenu />
      <CreateWorkspaceDialogView
        open={Boolean(createWorkspace)}
        projectId={createWorkspace?.projectId ?? ""}
        onClose={() => closeNavigatorOverlay("createWorkspace")}
        renderTaskRunSection={(draft) => <TaskRunSection {...draft} />}
      />
      <RenameWorkspaceDialogView
        open={Boolean(renameWorkspace)}
        projectId={renameWorkspace?.projectId ?? ""}
        workspaceId={renameWorkspace?.workspaceId ?? ""}
        onClose={() => closeNavigatorOverlay("renameWorkspace")}
      />
      <ProjectConfigDialogView
        open={Boolean(projectConfig)}
        repoId={projectConfig?.projectId ?? ""}
        onClose={() => closeNavigatorOverlay("projectConfig")}
      />
      {deleteWorkspace ? (
        <DeleteWorkspaceDialog
          workspaceId={deleteWorkspace.workspaceId}
          onClose={() => closeNavigatorOverlay("deleteWorkspace")}
        />
      ) : null}
      {deleteProject ? (
        <DeleteProjectDialog
          projectId={deleteProject.projectId}
          onClose={() => closeNavigatorOverlay("deleteProject")}
        />
      ) : null}
      <HoveredWorkspaceInfo />
    </>
  );
}

function HoveredWorkspaceInfo() {
  const hovered = navigatorOverlayStore((state) => state.hovered);
  const workspace = useWorkspaces()?.find((item) => item.id === hovered?.workspaceId);

  return (
    <WorkspaceInfoPopperView
      open={Boolean(workspace)}
      anchorEl={hovered?.anchorEl ?? null}
      workspace={workspace}
      onMouseEnter={keepWorkspaceHovered}
      onMouseLeave={unhoverWorkspace}
    >
      {workspace ? <WorkspaceGitInfo workspace={workspace} isPrimaryWorkspace={isLocalCheckout(workspace)} /> : null}
    </WorkspaceInfoPopperView>
  );
}
