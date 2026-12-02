import {
  DeleteProjectDialog,
  WorkspaceErrorStateView,
  resolveWorkspaceProjectId,
  useProjects,
} from "@renderer/domains/workspace";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { useState } from "react";

type WorkspaceErrorPaneViewProps = {
  workspace: WorkspaceRecord;
};

/** Composes workspace error recovery with the project deletion dialog. */
export function WorkspaceErrorPaneView({ workspace }: WorkspaceErrorPaneViewProps) {
  const projects = useProjects();
  const projectId = resolveWorkspaceProjectId(workspace);
  const canDeleteProject = workspace.health === "path-missing" && projects.some((project) => project.id === projectId);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  return (
    <>
      <WorkspaceErrorStateView
        workspace={workspace}
        onDeleteProject={canDeleteProject ? () => setIsDeleteOpen(true) : undefined}
      />
      {isDeleteOpen ? <DeleteProjectDialog projectId={projectId} onClose={() => setIsDeleteOpen(false)} /> : null}
    </>
  );
}
