import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { type ReactNode, useLayoutEffect } from "react";
import { useProject } from "../../../queries/projectLookups";
import { useWorkspace } from "../../../queries/workspaceLookups";
import { CreateWorkspaceDialog } from "../../create-workspace/CreateWorkspaceDialog";
import { DeleteProjectDialog } from "../../delete-project/DeleteProjectDialog";
import { DeleteFolderDialog } from "../../delete-workspace/DeleteFolderDialog";
import { DeleteWorkspaceDialog } from "../../delete-workspace/DeleteWorkspaceDialog";
import { EditFolderDialog } from "../../edit-folder/EditFolderDialog";
import { ProjectConfigDialog } from "../../project-config/ProjectConfigDialog";
import { RenameWorkspaceDialog } from "../../rename-workspace/RenameWorkspaceDialog";
import { ProjectMenu } from "./ProjectMenu";
import { WorkspaceInfoPopper } from "./WorkspaceInfoPopper";
import { WorkspaceMenu } from "./WorkspaceMenu";
import {
  hoveredWorkspaceStore,
  keepWorkspaceHovered,
  resetHoveredWorkspace,
  unhoverWorkspace,
} from "./hoveredWorkspaceStore";
import { closeAllPopups, closePopup, usePopup } from "./navigatorPopupStore";

/** Renders what Git knows about a workspace in the info popper; Git provides it, App passes it in. */
export type RenderGitInfo = (workspace: WorkspaceRecord) => ReactNode;

/** The menus, dialogs and info popper the navigator's rows open. */
export function NavigatorPopups({ renderGitInfo }: { renderGitInfo: RenderGitInfo }) {
  const configuredProject = useProject(usePopup("projectConfig")?.projectId);
  const deleteProject = usePopup("deleteProject");
  const createWorkspace = usePopup("createWorkspace");
  const renamedWorkspace = useWorkspace(usePopup("renameWorkspace")?.workspaceId);
  const deleteWorkspace = usePopup("deleteWorkspace");
  const editedFolder = useWorkspace(usePopup("editFolder")?.workspaceId);
  const deleteFolder = usePopup("deleteFolder");

  // A popup asked for while the navigator was away must not open when it comes back.
  useLayoutEffect(() => {
    closeAllPopups();
    return () => {
      closeAllPopups();
      resetHoveredWorkspace();
    };
  }, []);

  return (
    <>
      <ProjectMenu />
      <WorkspaceMenu />
      {createWorkspace ? (
        <CreateWorkspaceDialog projectId={createWorkspace.projectId} onClose={() => closePopup("createWorkspace")} />
      ) : null}
      {renamedWorkspace ? (
        <RenameWorkspaceDialog workspace={renamedWorkspace} onClose={() => closePopup("renameWorkspace")} />
      ) : null}
      {editedFolder ? <EditFolderDialog folder={editedFolder} onClose={() => closePopup("editFolder")} /> : null}
      {configuredProject ? (
        <ProjectConfigDialog project={configuredProject} onClose={() => closePopup("projectConfig")} />
      ) : null}
      {deleteWorkspace ? (
        <DeleteWorkspaceDialog
          workspaceId={deleteWorkspace.workspaceId}
          onClose={() => closePopup("deleteWorkspace")}
        />
      ) : null}
      {deleteFolder ? (
        <DeleteFolderDialog workspaceId={deleteFolder.workspaceId} onClose={() => closePopup("deleteFolder")} />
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
  const workspace = useWorkspace(hovered?.workspaceId);

  return (
    <WorkspaceInfoPopper
      open={Boolean(workspace)}
      anchorEl={hovered?.anchorEl ?? null}
      workspace={workspace}
      onMouseEnter={keepWorkspaceHovered}
      onMouseLeave={unhoverWorkspace}
    >
      {workspace ? renderGitInfo(workspace) : null}
    </WorkspaceInfoPopper>
  );
}
