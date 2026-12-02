import { daemonClient } from "@renderer/transport/daemon";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { isFolderWorkspace } from "../local-folder";
import { getWorkspaces } from "../state/workspaceLookups";

import { promoteGitLocalProject } from "../commands/projectCommands";
import { getProjects } from "../state/projectLookups";

/** Rechecks git-local projects when the daemon reports a git change in one of their worktrees. */
export function createGitLocalProjectPromotionRuntime() {
  const promotionProjectIds = new Set<string>();

  async function checkGitLocalProjects(changedWorktreePaths?: Set<string>): Promise<void> {
    const workspacePathsByProjectId = new Map<string, Set<string>>();
    for (const workspace of getWorkspaces()) {
      if (isFolderWorkspace(workspace)) {
        continue;
      }
      const projectId = workspace.projectId;
      const worktreePath = workspace.localPath;
      if (!projectId || !worktreePath) {
        continue;
      }
      const workspacePaths = workspacePathsByProjectId.get(projectId) ?? new Set<string>();
      workspacePaths.add(worktreePath);
      workspacePathsByProjectId.set(projectId, workspacePaths);
    }

    await Promise.all(
      getProjects()
        .filter((project) => project.sourceType === "git-local")
        .map(async (project) => {
          if (promotionProjectIds.has(project.id)) {
            return;
          }
          const worktreePaths = workspacePathsByProjectId.get(project.id);
          if (!worktreePaths) {
            return;
          }
          const matchingWorktreePath = changedWorktreePaths
            ? Array.from(worktreePaths).find((worktreePath) => changedWorktreePaths.has(worktreePath))
            : Array.from(worktreePaths)[0];
          if (!matchingWorktreePath) {
            return;
          }
          promotionProjectIds.add(project.id);
          try {
            const inspection = await daemonClient.call("git.inspectPath", { path: matchingWorktreePath });
            const remoteUrl = inspection.remoteUrl?.trim();
            if (inspection.isGitRepository && remoteUrl) {
              await promoteGitLocalProject(project.id, remoteUrl);
            }
          } catch (error) {
            console.error("Failed to inspect git-local project for promotion", {
              projectId: project.id,
              worktreePath: matchingWorktreePath,
              error,
            });
          } finally {
            promotionProjectIds.delete(project.id);
          }
        }),
    );
  }

  return {
    /** Starts the initial origin check and watcher-driven rechecks. */
    start(): () => void {
      // fire-and-forget: promotion failures are logged and must not block runtime startup.
      void checkGitLocalProjects();
      return subscribeDaemonEvent("git.changed", ({ workspaceWorktreePath }) => {
        // fire-and-forget: promotion failures are logged and must not block event delivery.
        void checkGitLocalProjects(new Set([workspaceWorktreePath]));
      });
    },
  };
}

export type GitLocalProjectPromotionRuntime = ReturnType<typeof createGitLocalProjectPromotionRuntime>;
