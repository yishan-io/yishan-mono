import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { promoteGitLocalProject } from "../commands/promoteGitLocalProject";
import { getProjects } from "../queries/projectLookups";
import { getWorkspaces, isWorkspaceListLoaded } from "../queries/workspaceLookups";

/**
 * Promotes git-local projects whose checkout got an origin remote. Checks all
 * of them when a scope's list first loads, and one when git changes in one of
 * its worktrees.
 */
export function startGitLocalPromotion(): () => void {
  const checkingProjectIds = new Set<string>();
  let checkedScope: string | undefined;

  const checkProject = async (projectId: string, path: string) => {
    if (checkingProjectIds.has(projectId)) return;
    checkingProjectIds.add(projectId);
    try {
      const { isGitRepository, remoteUrl } = await daemonClient.call("git.inspectPath", { path });
      if (isGitRepository && remoteUrl?.trim()) await promoteGitLocalProject(projectId, remoteUrl.trim());
    } catch (error) {
      console.error("Failed to inspect git-local project for promotion", { projectId, path, error });
    } finally {
      checkingProjectIds.delete(projectId);
    }
  };

  const checkProjects = (changedPath?: string) => {
    for (const project of getProjects()) {
      if (project.sourceType !== "git-local") continue;
      const path = getWorkspaces().find(
        ({ projectId, localPath }) =>
          projectId === project.id && localPath && (changedPath === undefined || localPath === changedPath),
      )?.localPath;
      // fire-and-forget: a failure is logged, and the next change checks again.
      if (path) void checkProject(project.id, path);
    }
  };

  const checkLoadedScope = () => {
    if (!isWorkspaceListLoaded()) return;
    const scope = JSON.stringify(getQueryScope());
    if (scope === checkedScope) return;
    checkedScope = scope;
    checkProjects();
  };

  checkLoadedScope();
  const stopLists = rendererQueryClient.getQueryCache().subscribe(checkLoadedScope);
  const stopGit = subscribeDaemonEvent("git.changed", ({ workspaceWorktreePath }) =>
    checkProjects(workspaceWorktreePath),
  );
  return () => {
    stopLists();
    stopGit();
  };
}
