import { daemonClient } from "@renderer/transport/daemon";
import { projectPath } from "../project/projectRules";
import { getProjects } from "../queries/projectLookups";
import { getWorkspaces } from "../queries/workspaceLookups";

/**
 * Asks the local daemon to add or remove the `.my-context` link in every
 * known workspace worktree for the given project. Git projects use the
 * shared per-repo context root via a symlink; non-git projects use a real
 * `.my-context` directory in each worktree (`nonGit: true`, no repoKey).
 * Failures are logged but do not throw so the user-facing project update is
 * still considered successful.
 */
export async function syncProjectContextLinks(
  input: {
    projectId: string;
    repoKey: string | null;
    enabled: boolean;
  },
  isCurrentScope: () => boolean = () => true,
): Promise<void> {
  const project = getProjects().find((item) => item.id === input.projectId);
  const isNonGit = project?.sourceType === "unknown";
  const repoKey = isNonGit ? "" : (input.repoKey?.trim() ?? "");
  if (!isNonGit && !repoKey) {
    if (import.meta.env.DEV) {
      console.debug("skip context sync: missing repoKey", input);
    }
    return;
  }
  const candidatePaths = new Set<string>();

  for (const workspace of getWorkspaces()) {
    const ownsProject = workspace.projectId === input.projectId;
    if (!ownsProject) {
      continue;
    }
    const path = workspace.localPath;
    if (path) {
      candidatePaths.add(path);
    }
  }

  // Primary repos may surface only via the project record (no workspace entry yet).
  const checkoutPath = project ? projectPath(project) : "";
  if (checkoutPath) candidatePaths.add(checkoutPath);

  if (candidatePaths.size === 0) {
    return;
  }

  try {
    if (!isCurrentScope()) return;
    await daemonClient.call("workspace.syncContextLink", {
      repoKey,
      projectId: input.projectId,
      nonGit: isNonGit,
      enabled: input.enabled,
      worktreePaths: Array.from(candidatePaths),
    });
    if (import.meta.env.DEV) {
      console.debug("context sync ok", { input });
    }
  } catch (error) {
    console.error("Failed to sync project context links across workspaces", error);
  }
}
