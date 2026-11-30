import { fileRpc } from "@renderer/domains/files";
import { getProjectOfWorkspace, supportsGitFeatures } from "@renderer/domains/project";

import { getWorkspace, getWorkspaceByWorktreePath, isFolderWorkspace } from "@renderer/domains/workspace";
import type { GitChangesBySection } from "@shared/contracts/generated/daemon";
import { gitRpc } from "../daemon/daemonGitClient";

const inFlightListGitChangesByWorkspaceId = new Map<string, Promise<GitChangesBySection>>();
const inFlightGitAuthorNameByWorkspaceId = new Map<string, Promise<string | null>>();
const gitAuthorNameByWorkspaceId = new Map<string, string | null>();

/** Resolves a workspaceId from store when only a worktreePath is available (repo-root branch listing). */
function resolveWorkspaceIdFromPath(workspaceWorktreePath: string): string {
  const workspace = getWorkspaceByWorktreePath(workspaceWorktreePath);
  if (!workspace?.id) {
    throw new Error(`workspaceId is required for worktree path: ${workspaceWorktreePath}`);
  }
  return workspace.id;
}

/** Lists git changes grouped by section for one workspace. */
export async function listGitChanges(params: { workspaceId: string }) {
  const workspaceId = params.workspaceId.trim();

  // Non-git projects have no git state: return empty sections instead of
  // hitting the daemon guard, which would surface a noisy RPC error from
  // mount-time consumers (file-tree badges, changes tab).
  const workspace = getWorkspace(workspaceId);
  const project = getProjectOfWorkspace(workspace);
  if (isFolderWorkspace(workspace) || !supportsGitFeatures(project?.sourceType)) {
    return { staged: [], unstaged: [], untracked: [] };
  }

  const inFlightRequest = inFlightListGitChangesByWorkspaceId.get(workspaceId);
  if (inFlightRequest) {
    return await inFlightRequest;
  }

  const request = (async () => {
    return await gitRpc().listChanges({ workspaceId });
  })();

  inFlightListGitChangesByWorkspaceId.set(workspaceId, request);
  try {
    return await request;
  } finally {
    inFlightListGitChangesByWorkspaceId.delete(workspaceId);
  }
}

/** Inspects a workspace for git repository metadata including the current branch. */
export async function inspectGitRepository(params: { workspaceId: string }): Promise<{
  isGitRepository: boolean;
  repositoryRoot?: string;
  remoteUrl?: string;
  currentBranch?: string;
}> {
  const workspace = getWorkspace(params.workspaceId.trim());

  // Folder workspaces have no git repository: never fire git.inspect for them.
  if (isFolderWorkspace(workspace)) {
    return { isGitRepository: false };
  }

  return gitRpc().inspect({ workspaceId: params.workspaceId });
}

/** Lists available branch names for one workspace. */
export async function listGitBranches(params: { workspaceId?: string; workspaceWorktreePath?: string }) {
  const workspaceId =
    params.workspaceId?.trim() ||
    (params.workspaceWorktreePath ? resolveWorkspaceIdFromPath(params.workspaceWorktreePath.trim()) : "");
  if (!workspaceId) {
    throw new Error("workspaceId or workspaceWorktreePath is required");
  }
  return gitRpc().listBranches({ workspaceId });
}

/** Reads one repository's resolved git `user.name` value for branch-prefix `Git author` usage. */
export async function getGitAuthorName(params: { workspaceId: string }) {
  const workspaceId = params.workspaceId.trim();
  if (gitAuthorNameByWorkspaceId.has(workspaceId)) {
    return gitAuthorNameByWorkspaceId.get(workspaceId) ?? null;
  }

  const inFlightRequest = inFlightGitAuthorNameByWorkspaceId.get(workspaceId);
  if (inFlightRequest) {
    return await inFlightRequest;
  }

  const request = (async () => {
    return await gitRpc().getAuthorName({ workspaceId });
  })();

  inFlightGitAuthorNameByWorkspaceId.set(workspaceId, request);
  try {
    const authorName = (await request) ?? null;
    if (authorName !== null) {
      gitAuthorNameByWorkspaceId.set(workspaceId, authorName);
    }
    return authorName;
  } finally {
    inFlightGitAuthorNameByWorkspaceId.delete(workspaceId);
  }
}
