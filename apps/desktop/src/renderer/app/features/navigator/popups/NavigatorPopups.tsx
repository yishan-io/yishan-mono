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
import {
  hoveredWorkspaceStore,
  keepWorkspaceHovered,
  resetHoveredWorkspace,
  unhoverWorkspace,
} from "./hoveredWorkspaceStore";
import { isLocalCheckout } from "./isLocalCheckout";
import { closeAllPopups, closePopup, openCreateWorkspace, usePopup } from "./navigatorPopupStore";

/** The menus, dialogs and info popper the navigator's rows open. */
export function NavigatorPopups() {
  const projectConfig = usePopup("projectConfig");
  const deleteProject = usePopup("deleteProject");
  const createWorkspace = usePopup("createWorkspace");
  const renameWorkspace = usePopup("renameWorkspace");
  const deleteWorkspace = usePopup("deleteWorkspace");

  useEffect(() => subscribeOpenCreateWorkspaceDialog(({ projectId }) => openCreateWorkspace(projectId)), []);

  useEffect(
    () => () => {
      closeAllPopups();
      resetHoveredWorkspace();
    },
    [],
  );

  return (
    <>
      <ProjectMenu />
      <WorkspaceMenu />
      <CreateWorkspaceDialogView
        open={Boolean(createWorkspace)}
        projectId={createWorkspace?.projectId ?? ""}
        onClose={() => closePopup("createWorkspace")}
        renderTaskRunSection={(draft) => <TaskRunSection {...draft} />}
      />
      <RenameWorkspaceDialogView
        open={Boolean(renameWorkspace)}
        projectId={renameWorkspace?.projectId ?? ""}
        workspaceId={renameWorkspace?.workspaceId ?? ""}
        onClose={() => closePopup("renameWorkspace")}
      />
      <ProjectConfigDialogView
        open={Boolean(projectConfig)}
        repoId={projectConfig?.projectId ?? ""}
        onClose={() => closePopup("projectConfig")}
      />
      {deleteWorkspace ? (
        <DeleteWorkspaceDialog
          workspaceId={deleteWorkspace.workspaceId}
          onClose={() => closePopup("deleteWorkspace")}
        />
      ) : null}
      {deleteProject ? (
        <DeleteProjectDialog projectId={deleteProject.projectId} onClose={() => closePopup("deleteProject")} />
      ) : null}
      <HoveredWorkspaceInfo />
    </>
  );
}

function HoveredWorkspaceInfo() {
  const hovered = hoveredWorkspaceStore((state) => state.hovered);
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
