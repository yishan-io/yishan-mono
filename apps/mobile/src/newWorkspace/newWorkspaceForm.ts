import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { hasGit } from "@yishan-io/core/git";

/** A project a workspace can be created in: its own checkout is a git repository. */
export type CreatableProject = { projectId: string; name: string; primary: WorkspaceRecord };

/** The visible projects whose own checkout is a git repository, in the daemon's order. */
export function creatableProjects(projects: ProjectWithWorkspaces[]): CreatableProject[] {
  return projects.flatMap((project) => {
    const primary = project.workspaces.find(
      (workspace) => workspace.kind === "primary" && workspace.status !== "closed",
    );
    return !project.hidden && hasGit(primary) ? [{ projectId: project.id, name: project.name, primary }] : [];
  });
}

/** The first line of what to do, as the agent session's first message names it. */
export function firstLine(text: string): string {
  return text.trim().split("\n")[0]?.trim() ?? "";
}
