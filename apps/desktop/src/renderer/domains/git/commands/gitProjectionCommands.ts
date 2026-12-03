import { getProjectOfWorkspace, supportsGitFeatures } from "@renderer/domains/workspace";

import { getWorkspace, isFolderWorkspace, workspaceStatusStore } from "@renderer/domains/workspace";

/**
 * Git feature projection Commands (desktop6-adjust.md W4).
 *
 * Owns Git polling and projection updates that previously lived in the
 * Workspace feature commands: workspace git change refresh, pull-request
 * refresh, and pull-request history queries. Git reads Workspace paths
 * through the Workspace public API and writes the projections to its own
 * Store, except the change totals, which the workspace row shows.
 */
import { daemonClient } from "@renderer/transport/daemon";
import { isWorkspaceNotFoundError } from "@shared/errors/getErrorMessage";
import type { WorkspacePullRequestRecord } from "../api/types";
import {
  countGitChangeFiles,
  countUniqueChangedPaths,
  processGitChangeSections,
  sumGitChangeLines,
} from "../changes/gitChangeSections";
import { gitProjectionStore } from "../state/gitProjectionStore";

/**
 * Resolves the normalized target branch (origin-prefixed) for a workspace,
 * matching the convention used by the Changes tab comparison.
 */
function resolveWorkspaceTargetBranch(workspaceId: string): string | undefined {
  const workspace = getWorkspace(workspaceId);
  const sourceBranch = workspace?.sourceBranch?.trim();
  if (!sourceBranch) {
    return undefined;
  }

  if (sourceBranch.startsWith("origin/") || sourceBranch.includes("/")) {
    return sourceBranch;
  }
  return `origin/${sourceBranch}`;
}

/** Loads workspace git change sections and stores the aggregated count.
 *
 * The count combines:
 * 1. Uncommitted working-tree changes (staged + unstaged + untracked file count).
 * 2. Committed branch-diff changes against the workspace's source branch
 *    (files changed between merge-base and HEAD).
 *
 * The two sets are merged by unique file path so a file that appears in both
 * the branch diff and the working tree is only counted once.
 *
 * The totals (additions/deletions) similarly combine both sources.
 */
export async function refreshWorkspaceGitChanges(workspaceId: string): Promise<void> {
  if (!workspaceId) {
    return;
  }

  const workspace = getWorkspace(workspaceId);
  if (!workspace) {
    return;
  }

  // Folder workspaces (kind="folder"/sentinel project id) and non-git
  // projects have no git state to poll.
  if (isFolderWorkspace(workspace)) {
    return;
  }
  const project = getProjectOfWorkspace(workspace);
  if (!supportsGitFeatures(project?.sourceType)) {
    return;
  }

  if (workspace.state && workspace.state !== "active") {
    return;
  }

  const workspaceWorktreePath = workspace.localPath;
  if (!workspaceWorktreePath) {
    return;
  }

  try {
    const targetBranch = resolveWorkspaceTargetBranch(workspaceId);

    // Fetch uncommitted changes and (optionally) branch diff summary in parallel.
    const [sections, branchSummary] = await Promise.all([
      daemonClient.call("git.listChanges", { workspaceId }),
      targetBranch ? daemonClient.call("git.branchDiffSummary", { workspaceId, targetBranch }) : Promise.resolve(null),
    ]);

    const changes = processGitChangeSections(sections);
    const uncommittedCount = countGitChangeFiles(changes);
    const uncommittedTotals = sumGitChangeLines(changes);

    if (!branchSummary) {
      // No source branch configured — fall back to uncommitted-only count.
      gitProjectionStore.getState().setWorkspaceGitChangesCount(workspaceId, uncommittedCount);
      workspaceStatusStore.getState().setChangeTotals(workspaceId, uncommittedTotals);
      return;
    }

    const combinedCount = countUniqueChangedPaths(branchSummary.files, changes);
    const combinedTotals = {
      additions: branchSummary.additions + uncommittedTotals.additions,
      deletions: branchSummary.deletions + uncommittedTotals.deletions,
    };

    gitProjectionStore.getState().setWorkspaceGitChangesCount(workspaceId, combinedCount);
    workspaceStatusStore.getState().setChangeTotals(workspaceId, combinedTotals);
  } catch (error) {
    if (isWorkspaceNotFoundError(error)) {
      return;
    }
    console.error("Failed to refresh workspace git changes", error);
  }
}

/** Re-queries the daemon for the selected workspace pull request state. */
export async function refreshWorkspacePullRequest(workspaceId: string): Promise<void> {
  if (!workspaceId) {
    return;
  }

  const workspace = getWorkspace(workspaceId);
  if (!workspace) {
    return;
  }

  // Folder workspaces have no git state nor pull requests: never query the daemon.
  if (isFolderWorkspace(workspace)) {
    return;
  }

  try {
    const refreshedWorkspace = await daemonClient.call("workspace.refreshPullRequest", { workspaceId });

    gitProjectionStore.getState().setWorkspacePullRequest(workspaceId, refreshedWorkspace.pullRequest);
  } catch (error) {
    console.error("Failed to refresh workspace pull request", error);
    throw error;
  }
}
