import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { type ReactNode, useEffect } from "react";
import { subscribeOpenCreateWorkspaceDialog } from "../../../commands/workspaceCommands";
import { isLocalCheckout } from "../../../state/isLocalCheckout";
import { useWorkspaces } from "../../../state/workspaceLookups";
import { CreateWorkspaceDialogView } from "../../create-workspace/CreateWorkspaceDialogView";
import { DeleteWorkspaceDialog } from "../../delete-workspace/DeleteWorkspaceDialog";
import { ProjectConfigDialogView } from "../../project-config/ProjectConfigDialogView";
import { DeleteProjectDialog } from "../../project-delete/DeleteProjectDialog";
import { RenameWorkspaceDialogView } from "../../rename-workspace/RenameWorkspaceDialogView";
import { WorkspaceInfoPopperView } from "../../workspace-status/WorkspaceInfoPopperView";
import { ProjectMenu } from "./ProjectMenu";
import { WorkspaceMenu } from "./WorkspaceMenu";
import {
  hoveredWorkspaceStore,
  keepWorkspaceHovered,
  resetHoveredWorkspace,
  unhoverWorkspace,
} from "./hoveredWorkspaceStore";
import { closeAllPopups, closePopup, openCreateWorkspace, usePopup } from "./navigatorPopupStore";

/** Renders what Git knows about a workspace in the info popper; Git provides it, App passes it in. */
export type RenderGitInfo = (workspace: WorkspaceRecord, isLocalCheckout: boolean) => ReactNode;

/** The menus, dialogs and info popper the navigator's rows open. */
export function NavigatorPopups({ renderGitInfo }: { renderGitInfo: RenderGitInfo }) {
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
      <HoveredWorkspaceInfo renderGitInfo={renderGitInfo} />
    </>
  );
}

function HoveredWorkspaceInfo({ renderGitInfo }: { renderGitInfo: RenderGitInfo }) {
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
      {workspace ? renderGitInfo(workspace, isLocalCheckout(workspace)) : null}
    </WorkspaceInfoPopperView>
  );
}
