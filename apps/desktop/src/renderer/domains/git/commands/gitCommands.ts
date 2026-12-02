import { getProjectOfWorkspace, supportsGitFeatures } from "@renderer/domains/workspace";

import { getWorkspace, isFolderWorkspace } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import type { GitChangesBySection } from "@shared/contracts/generated/daemon";

const inFlightListGitChangesByWorkspaceId = new Map<string, Promise<GitChangesBySection>>();

/** Lists git changes grouped by section for one workspace. */
export async function listGitChanges(params: { workspaceId: string }) {
  const { workspaceId } = params;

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

  const request = daemonClient.call("git.listChanges", { workspaceId });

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
  const workspace = getWorkspace(params.workspaceId);

  // Folder workspaces have no git repository: never fire git.inspect for them.
  if (isFolderWorkspace(workspace)) {
    return { isGitRepository: false };
  }

  return daemonClient.call("git.inspect", { workspaceId: params.workspaceId });
}

/** Lists available branch names for one workspace. */
