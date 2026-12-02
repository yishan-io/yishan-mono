import { call, subscribeConnectionStatus } from "@renderer/transport/daemon";
import type { CloseCommand, Workspace, WorkspaceCloseResult } from "@shared/contracts/generated/daemon";
import {
  type DaemonWorkspacePullRequestRecord,
  normalizeWorktreePath,
  toPullRequestRecord,
} from "./daemonWorkspaceWire";

/** What the Workspace Domain says to close a workspace: the id, or a path or cwd that resolves to it. */
export type WorkspaceCloseExecutionInput = Pick<
  CloseCommand,
  "workspaceId" | "organizationId" | "projectId" | "branch" | "removeBranch" | "postHook"
>;

/**
 * Worktree path → workspace id cache owned by the workspace Domain. It is cleared when the daemon
 * reconnects, so the subscription is made on first use.
 */
const workspaceIdByWorktreePath = new Map<string, string>();
let isCacheSubscribed = false;

function cacheWorkspaceId(workspace: Pick<Workspace, "id" | "path">): void {
  if (!isCacheSubscribed) {
    isCacheSubscribed = true;
    subscribeConnectionStatus((status) => {
      if (status === "connected") workspaceIdByWorktreePath.clear();
    });
  }
  workspaceIdByWorktreePath.set(normalizeWorktreePath(workspace.path), workspace.id);
}

/** Refreshes one workspace's pull request on the daemon and remembers its worktree path. */
export async function fetchRefreshedWorkspace(workspaceId: string): Promise<Workspace> {
  const workspace = await call("workspace.refreshPullRequest", { workspaceId });
  cacheWorkspaceId(workspace);
  return workspace;
}

/** Finds the open workspace at a worktree path (or checks a preferred id), refreshing the cache from the daemon. */
async function ensureIdByWorktreePath(worktreePath: string, preferredWorkspaceId?: string): Promise<string> {
  const path = normalizeWorktreePath(worktreePath);
  if (!preferredWorkspaceId) {
    const cachedWorkspaceId = workspaceIdByWorktreePath.get(path);
    if (cachedWorkspaceId) return cachedWorkspaceId;
  }

  const workspaces = await call("list");
  for (const workspace of workspaces) cacheWorkspaceId(workspace);
  if (preferredWorkspaceId) {
    if (workspaces.some((workspace) => workspace.id === preferredWorkspaceId)) return preferredWorkspaceId;
    throw new Error(`daemon workspace not found for id: ${preferredWorkspaceId}`);
  }
  const existing = workspaces.find((workspace) => normalizeWorktreePath(workspace.path) === path);
  if (existing) return existing.id;
  throw new Error(`daemon workspace is not open for path: ${path}`);
}

/** Resolves a workspace id from an id, a worktree path or a cwd. */
export async function resolveWorkspaceId(input: {
  workspaceId?: string;
  workspaceWorktreePath?: string;
  cwd?: string;
}): Promise<string> {
  const path = input.workspaceWorktreePath || input.cwd;
  if (path) return await ensureIdByWorktreePath(path, input.workspaceId);
  if (input.workspaceId) return input.workspaceId;
  throw new Error("workspaceId or workspaceWorktreePath is required");
}

/** Closes a workspace (resolving its id first) and removes its worktree and, optionally, its branch. */
export async function closeWorkspaceOnDaemon(input: WorkspaceCloseExecutionInput): Promise<WorkspaceCloseResult> {
  const { organizationId, projectId, branch, removeBranch = false, postHook = "" } = input;
  const workspaceId = await resolveWorkspaceId(input);
  return await call("workspace.close", {
    workspaceId,
    organizationId,
    projectId,
    branch,
    removeBranch,
    forceWorktree: true,
    forceBranch: true,
    postHook,
  });
}

/** Lists the pull requests the daemon recorded for one workspace, newest detection first. */
export async function listWorkspacePullRequests(workspaceId: string): Promise<DaemonWorkspacePullRequestRecord[]> {
  const { pullRequests } = await call("workspace.listPullRequests", { workspaceId });
  return pullRequests.map(toPullRequestRecord);
}
