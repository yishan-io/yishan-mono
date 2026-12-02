import {
  ProjectDeleteDialogView,
  deleteProject,
  useProjectDeletionFlow,
  useProjects,
} from "@renderer/domains/workspace";
import { WorkspaceErrorStateView, resolveWorkspaceProjectId } from "@renderer/domains/workspace";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { useCallback } from "react";

type WorkspaceErrorPaneViewProps = {
  workspace: WorkspaceRecord;
};

/** Composes workspace error recovery with the existing project deletion flow. */
export function WorkspaceErrorPaneView({ workspace }: WorkspaceErrorPaneViewProps) {
  const projects = useProjects();
  const projectId = resolveWorkspaceProjectId(workspace);
  const canDeleteProject = workspace.health === "path-missing" && projects.some((project) => project.id === projectId);
  const {
    pendingProjectDeletion,
    isDeletingProject,
    projectDeletionError,
    handleRequestProjectDeletion,
    handleCancelProjectDeletion,
    handleConfirmProjectDeletion,
  } = useProjectDeletionFlow({ projects, deleteProject });
  const handleDeleteProject = useCallback(() => {
    handleRequestProjectDeletion(projectId);
  }, [handleRequestProjectDeletion, projectId]);

  return (
    <>
      <WorkspaceErrorStateView
        workspace={workspace}
        onDeleteProject={canDeleteProject ? handleDeleteProject : undefined}
      />
      <ProjectDeleteDialogView
        open={Boolean(pendingProjectDeletion)}
        repoName={pendingProjectDeletion?.projectName ?? ""}
        isDeleting={isDeletingProject}
        errorMessage={projectDeletionError}
        onCancel={handleCancelProjectDeletion}
        onConfirm={handleConfirmProjectDeletion}
      />
    </>
  );
}
