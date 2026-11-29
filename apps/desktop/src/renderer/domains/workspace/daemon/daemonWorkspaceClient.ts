import {
  type DaemonRequest,
  request,
  subscribeConnectionStatus as subscribeDaemonConnectionStatusFromTransport,
} from "@renderer/rpc";
import type { DaemonLocalFolder } from "../local-folder/snapshotTypes";
import type {
  DaemonFolderRecord,
  DaemonWorkspace,
  DaemonWorkspacePullRequestRecord,
  DaemonWorkspacePullRequestRow,
  WorkspaceCloseExecutionInput,
  WorkspaceCloseExecutionResponse,
  WorkspaceCloseProjectInput,
  WorkspaceCloseProjectOutput,
  WorkspaceCreateInput,
  WorkspaceCreateResponse,
  WorkspaceHealthInput,
  WorkspaceHealthOutput,
  WorkspaceImportLocalPathResult,
  WorkspaceListResponse,
  WorkspaceOpenProjectInput,
  WorkspaceOpenProjectOutput,
  WorkspaceRefreshPullRequestInput,
  WorkspaceSyncContextLinkInput,
  WorkspaceSyncContextLinkResponse,
} from "./daemonWorkspaceWire";
import { normalizeWorktreePath, toPullRequestRecord } from "./daemonWorkspaceWire";

const WORKSPACE_CREATE_TIMEOUT_MS = 40 * 60 * 1_000;

/** Result of atomically classifying and importing one local directory. */
export type LocalPathImport =
  | { kind: "folder"; folder: DaemonLocalFolder }
  | { kind: "git"; remoteUrl?: string; currentBranch?: string };

export function subscribeDaemonConnectionStatus(
  listener: (status: "connected" | "connecting" | "disconnected") => void,
): () => void {
  return subscribeDaemonConnectionStatusFromTransport(listener);
}

/** Maps one daemon folder row to the folder the Workspace Domain shows. */
function toLocalFolder({ id, localPath, name, state, health }: DaemonFolderRecord): DaemonLocalFolder {
  return { id, path: localPath, name, state, health };
}

/** Workspace namespace methods for the daemon RPC client. Inputs and results are trusted as typed. */
export class DaemonWorkspaceClient {
  constructor(
    private readonly invoke: DaemonRequest,
    readonly workspaceIdByWorktreePath: Map<string, string>,
  ) {}

  list(): Promise<DaemonWorkspace[]> {
    return this.invoke("list");
  }

  async refreshPullRequest({ workspaceId }: WorkspaceRefreshPullRequestInput): Promise<DaemonWorkspace> {
    const workspace = await this.invoke<DaemonWorkspace>("workspace.refreshPullRequest", { workspaceId });
    this.workspaceIdByWorktreePath.set(normalizeWorktreePath(workspace.path), workspace.id);
    return workspace;
  }

  /** Finds the open workspace at a worktree path (or checks a preferred id), refreshing the cache from the daemon. */
  async ensureIdByWorktreePath(worktreePath: string, preferredWorkspaceId?: string): Promise<string> {
    const path = normalizeWorktreePath(worktreePath);
    if (!preferredWorkspaceId) {
      const cachedWorkspaceId = this.workspaceIdByWorktreePath.get(path);
      if (cachedWorkspaceId) return cachedWorkspaceId;
    }

    const workspaces = await this.list();
    for (const workspace of workspaces) {
      this.workspaceIdByWorktreePath.set(normalizeWorktreePath(workspace.path), workspace.id);
    }
    if (preferredWorkspaceId) {
      if (workspaces.some((workspace) => workspace.id === preferredWorkspaceId)) return preferredWorkspaceId;
      throw new Error(`daemon workspace not found for id: ${preferredWorkspaceId}`);
    }
    const existing = workspaces.find((workspace) => normalizeWorktreePath(workspace.path) === path);
    if (existing) return existing.id;
    throw new Error(`daemon workspace is not open for path: ${path}`);
  }

  /** Resolves a workspace id from an id, a worktree path or a cwd. */
  async resolveId(input: { workspaceId?: string; workspaceWorktreePath?: string; cwd?: string }): Promise<string> {
    const path = input.workspaceWorktreePath || input.cwd;
    if (path) return await this.ensureIdByWorktreePath(path, input.workspaceId);
    if (input.workspaceId) return input.workspaceId;
    throw new Error("workspaceId or workspaceWorktreePath is required");
  }

  createWorkspace(input: WorkspaceCreateInput): Promise<WorkspaceCreateResponse> {
    return this.invoke("workspace.create", input, WORKSPACE_CREATE_TIMEOUT_MS);
  }

  async rename(workspaceId: string, name: string): Promise<void> {
    await this.invoke("workspace.rename", { workspaceId, name });
  }

  syncContextLink(input: WorkspaceSyncContextLinkInput): Promise<WorkspaceSyncContextLinkResponse> {
    return this.invoke("workspace.syncContextLink", input);
  }

  async close(input: WorkspaceCloseExecutionInput): Promise<WorkspaceCloseExecutionResponse> {
    const { organizationId, projectId, branch, removeBranch = false, postHook = "" } = input;
    const workspaceId = await this.resolveId(input);
    return this.invoke("workspace.close", {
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
  async listPullRequests(workspaceId: string): Promise<DaemonWorkspacePullRequestRecord[]> {
    const { pullRequests } = await this.invoke<{ pullRequests: DaemonWorkspacePullRequestRow[] }>(
      "workspace.listPullRequests",
      { workspaceId },
    );
    return pullRequests.map(toPullRequestRecord);
  }

  health(input: WorkspaceHealthInput): Promise<WorkspaceHealthOutput> {
    return this.invoke("workspace.health", input);
  }

  openProject(input: WorkspaceOpenProjectInput): Promise<WorkspaceOpenProjectOutput> {
    return this.invoke("workspace.openProject", input);
  }

  closeProject(input: WorkspaceCloseProjectInput): Promise<WorkspaceCloseProjectOutput> {
    return this.invoke("workspace.closeProject", input);
  }

  async importLocalPath(input: { path: string; name?: string; organizationId?: string }): Promise<LocalPathImport> {
    const result = await this.invoke<WorkspaceImportLocalPathResult>("workspace.importLocalPath", input);
    if (result.kind === "git") return { kind: "git", remoteUrl: result.remoteUrl, currentBranch: result.currentBranch };
    // The daemon always returns the folder it created for a non-git directory.
    return { kind: "folder", folder: toLocalFolder(result.folder as DaemonFolderRecord) };
  }

  /** Lists daemon folders, scoped to `organizationId` when given (all folders otherwise). */
  async listLocalFolders(organizationId?: string): Promise<DaemonLocalFolder[]> {
    const folders = organizationId
      ? await this.invoke<DaemonFolderRecord[]>("workspace.listLocalFolders", { organizationId })
      : await this.invoke<DaemonFolderRecord[]>("workspace.listLocalFolders");
    return folders.map(toLocalFolder);
  }

  /** Assigns every legacy folder that has no organization to `organizationId`. */
  async adoptLocalFolders(organizationId: string): Promise<void> {
    await this.invoke("workspace.adoptLocalFolders", { organizationId });
  }

  async deleteLocalFolder({ id }: { id: string }): Promise<void> {
    await this.invoke("workspace.deleteLocalFolder", { id });
  }
}

let cachedWorkspaceRpc: DaemonWorkspaceClient | null = null;

/**
 * Lazily resolves the workspace Domain RPC adapter over the root transport
 * (dependency direction: Domain RPC adapter → root RPC transport).
 */
export async function getWorkspaceRpc(): Promise<DaemonWorkspaceClient> {
  if (!cachedWorkspaceRpc) {
    const workspaceIdByWorktreePath = new Map<string, string>();
    // The worktree-path cache is workspace Domain state (desktop8 Phase 31):
    // the workspace adapter owns it and clears it when the daemon reconnects
    // (matching the transport's previous reconnect behavior).
    subscribeDaemonConnectionStatusFromTransport((status) => {
      if (status === "connected") {
        workspaceIdByWorktreePath.clear();
      }
    });
    cachedWorkspaceRpc = new DaemonWorkspaceClient(request, workspaceIdByWorktreePath);
  }
  return cachedWorkspaceRpc;
}
