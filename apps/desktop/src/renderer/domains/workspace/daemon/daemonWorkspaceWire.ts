import type { WorkspaceLifecycleScriptWarning } from "../state/workspaceLifecycleNoticeStore";

/**
 * Workspace daemon wire types, as the daemon sends them (apps/cli/internal/workspace/model.go,
 * internal/rpc/types.go). The daemon is trusted to match them.
 */

/** Normalizes one worktree path for the path → workspace id cache keys. */
export function normalizeWorktreePath(worktreePath: string): string {
  const trimmedPath = worktreePath.trim();
  if (!trimmedPath) {
    return "";
  }

  const slashNormalizedPath = trimmedPath.replace(/\\/g, "/");
  if (slashNormalizedPath === "/") {
    return "/";
  }

  return slashNormalizedPath.replace(/\/+$/, "");
}

export type DaemonWorkspace = {
  id: string;
  path: string;
  state?: string;
  health?: string;
  orgId?: string;
  projectId?: string;
  pullRequest?: DaemonWorkspacePullRequest;
};

export type DaemonWorkspacePullRequest = {
  number: number;
  title?: string;
  url?: string;
  branch?: string;
  baseBranch?: string;
  githubState?: string;
  status?: string;
  reviewDecision?: string;
  isDraft?: boolean;
  complete?: boolean;
  updatedAt?: string;
  checks?: DaemonWorkspacePullRequestCheck[];
  deployments?: DaemonWorkspacePullRequestDeployment[];
};

export type DaemonWorkspacePullRequestCheck = {
  name: string;
  workflow?: string;
  state: string;
  description?: string;
  url?: string;
};

export type DaemonWorkspacePullRequestDeployment = {
  id: number;
  environment?: string;
  state?: string;
  description?: string;
  environmentUrl?: string;
  createdAt?: string;
  updatedAt?: string;
  originalPayload?: string;
};

export type WorkspaceCreateInput = {
  workspaceId?: string;
  organizationId?: string;
  nodeId?: string;
  localTaskId?: string;
  repoKey?: string;
  sourcePath?: string;
  workspaceName?: string;
  projectId?: string;
  sourceBranch?: string;
  targetBranch?: string;
  contextEnabled?: boolean;
  setupHook?: string;
  taskRun?: {
    agentKind?: string;
    prompt?: string;
    model?: string;
  };
};

export type WorkspaceRefreshPullRequestInput = {
  workspaceId: string;
};

export type WorkspaceSyncContextLinkInput = {
  repoKey: string;
  /** Project id lets the daemon keep a promoted project's original UUID context directory. */
  projectId?: string;
  nonGit?: boolean;
  enabled: boolean;
  worktreePaths: string[];
};

export type WorkspaceSyncContextLinkResponse = {
  updated: string[];
  skipped: string[];
  errors: Record<string, string>;
};

export type WorkspaceCloseExecutionInput = {
  workspaceId: string;
  organizationId?: string;
  projectId?: string;
  branch?: string;
  removeBranch?: boolean;
  postHook?: string;
};

export type WorkspaceHealthInput = {
  workspaceId: string;
};

export type WorkspaceHealthOutput = {
  workspaceId: string;
  state: string;
  health?: string;
  path: string;
  error?: string;
};

export type WorkspaceOpenProjectInput = {
  workspaces: Array<{
    workspaceId: string;
    worktreePath: string;
    projectId?: string;
    orgId?: string;
    kind?: "folder" | "primary";
  }>;
};

export type WorkspaceOpenProjectOutput = {
  opened: string[];
  skipped: string[];
  errors: string[];
};

export type WorkspaceCloseProjectInput = {
  workspaceIds: string[];
};

export type WorkspaceCloseProjectOutput = {
  stopped: string[];
};

export type WorkspaceStateChangedEvent = {
  workspaceId: string;
  state: string;
  health?: string;
  removed: boolean;
};

export type WorkspaceListResponse = DaemonWorkspace[];

/** `workspace.create` accepts the request; the worktree arrives with `workspaceCreateCompleted`. */
export type WorkspaceCreateResponse = {
  id: string;
  status: string;
  workspaceName: string;
  branch: string;
};

export type WorkspaceCloseExecutionResponse = {
  workspace: { id: string; status: string };
  workspaceId: string;
  /** Processes the daemon could not stop; absent when every one stopped. */
  terminalCleanupErrors?: string[];
};

/** `workspaceCreateCompleted`'s lifecycle script warnings, in the notice shape. */
export type WorkspaceCreateWarnings = WorkspaceLifecycleScriptWarning[];

/** One local folder row as the daemon stores it. */
export type DaemonFolderRecord = {
  id: string;
  localPath: string;
  name?: string;
  state?: string;
  health?: string;
};

/** `workspace.importLocalPath`: a non-git directory becomes a folder; a git one is reported for a project. */
export type WorkspaceImportLocalPathResult = {
  kind: "folder" | "git";
  folder?: DaemonFolderRecord;
  remoteUrl?: string;
  currentBranch?: string;
};

/** One pull request the daemon recorded for a workspace (PR history). */
export type DaemonWorkspacePullRequestRecord = {
  id: string;
  workspaceId: string;
  organizationId: string;
  prId: string;
  title: string | null;
  url: string | null;
  branch: string | null;
  baseBranch: string | null;
  state: "open" | "closed" | "merged";
  metadata: Record<string, unknown> | null;
  detectedAt: string;
  resolvedAt: string | null;
};

/** A recorded pull request as the daemon sends it: `metadata` is a raw JSON snapshot. */
export type DaemonWorkspacePullRequestRow = Omit<DaemonWorkspacePullRequestRecord, "metadata"> & {
  metadata: string | null;
};

/** Parses a recorded pull request's JSON metadata snapshot. */
export function toPullRequestRecord(row: DaemonWorkspacePullRequestRow): DaemonWorkspacePullRequestRecord {
  return { ...row, metadata: row.metadata ? (JSON.parse(row.metadata) as Record<string, unknown>) : null };
}
