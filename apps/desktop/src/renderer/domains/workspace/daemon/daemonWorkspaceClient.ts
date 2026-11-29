import { request, subscribeConnectionStatus as subscribeDaemonConnectionStatusFromTransport } from "@renderer/rpc";
import {
  asRecord,
  readOptionalBoolean,
  readOptionalString,
  readOptionalStringArray,
} from "@shared/validation/primitiveReaders";
import type { DaemonLocalFolder } from "../local-folder/snapshotTypes";
import type {
  DaemonWorkspace,
  DaemonWorkspacePullRequest,
  DaemonWorkspacePullRequestRecord,
  WorkspaceCloseExecutionInput,
  WorkspaceCloseExecutionResponse,
  WorkspaceCloseProjectInput,
  WorkspaceCloseProjectOutput,
  WorkspaceCreateInput,
  WorkspaceCreateResponse,
  WorkspaceHealthInput,
  WorkspaceHealthOutput,
  WorkspaceListResponse,
  WorkspaceOpenProjectInput,
  WorkspaceOpenProjectOutput,
  WorkspaceRefreshPullRequestInput,
  WorkspaceStateChangedEvent,
  WorkspaceSyncContextLinkInput,
  WorkspaceSyncContextLinkResponse,
} from "./daemonWorkspaceWire";
import {
  normalizeWorktreePath,
  readDaemonLocalFolder,
  readDaemonWorkspacePullRequest,
  readDaemonWorkspacePullRequestRecord,
} from "./daemonWorkspaceWire";

type InvokeFn = (method: string, params?: unknown, timeoutMs?: number) => Promise<unknown>;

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

/**
 * Workspace wire DTOs (desktop7 Phase 24). Owned by the Workspace Domain
 * Infrastructure; the daemon payload shapes are the transport contract and
 * are mapped to Domain-owned types where the Domain owns semantics.
 */

export class DaemonWorkspaceClient {
  private readonly invoke: InvokeFn;
  readonly workspaceIdByWorktreePath: Map<string, string>;

  constructor(invoke: InvokeFn, workspaceIdByWorktreePath: Map<string, string>) {
    this.invoke = invoke;
    this.workspaceIdByWorktreePath = workspaceIdByWorktreePath;
  }

  async list(): Promise<DaemonWorkspace[]> {
    const result = await this.invoke("list");
    if (!Array.isArray(result)) {
      return [];
    }

    const workspaces: DaemonWorkspace[] = [];
    for (const candidate of result) {
      const record = asRecord(candidate);
      if (!record) {
        continue;
      }

      const id = readOptionalString(record.id);
      const path = readOptionalString(record.path);
      if (!id || !path) {
        continue;
      }

      workspaces.push({
        id,
        path: normalizeWorktreePath(path),
        state: readOptionalString(record.state),
        health: readOptionalString(record.health),
        orgId: readOptionalString(record.orgId),
        projectId: readOptionalString(record.projectId),
        pullRequest: readDaemonWorkspacePullRequest(record.pullRequest),
      });
    }

    return workspaces;
  }

  async refreshPullRequest(input: WorkspaceRefreshPullRequestInput): Promise<DaemonWorkspace> {
    const workspaceId = input.workspaceId.trim();
    if (!workspaceId) {
      throw new Error("workspaceId is required");
    }

    const record = asRecord(
      await this.invoke("workspace.refreshPullRequest", {
        workspaceId,
      }),
    );
    if (!record) {
      throw new Error("daemon workspace refreshPullRequest returned invalid response");
    }

    const id = readOptionalString(record.id) || workspaceId;
    const path = normalizeWorktreePath(readOptionalString(record.path) || "");
    if (id && path) {
      this.workspaceIdByWorktreePath.set(path, id);
    }
    return {
      id,
      path,
      orgId: readOptionalString(record.orgId),
      projectId: readOptionalString(record.projectId),
      pullRequest: readDaemonWorkspacePullRequest(record.pullRequest),
    };
  }

  async ensureIdByWorktreePath(worktreePath: string, preferredWorkspaceId?: string): Promise<string> {
    const normalizedWorktreePath = normalizeWorktreePath(worktreePath);
    const normalizedPreferredWorkspaceId = preferredWorkspaceId?.trim();
    if (normalizedPreferredWorkspaceId) {
      const workspaces = await this.list();
      for (const workspace of workspaces) {
        this.workspaceIdByWorktreePath.set(workspace.path, workspace.id);
      }

      const existingPreferredWorkspace = workspaces.find(
        (workspace) => workspace.id === normalizedPreferredWorkspaceId,
      );
      if (existingPreferredWorkspace) {
        return existingPreferredWorkspace.id;
      }

      throw new Error(`daemon workspace not found for id: ${normalizedPreferredWorkspaceId}`);
    }

    const cachedWorkspaceId = this.workspaceIdByWorktreePath.get(normalizedWorktreePath);
    if (cachedWorkspaceId) {
      return cachedWorkspaceId;
    }

    const workspaces = await this.list();
    for (const workspace of workspaces) {
      this.workspaceIdByWorktreePath.set(workspace.path, workspace.id);
    }

    const existingWorkspace = workspaces.find((workspace) => workspace.path === normalizedWorktreePath);
    if (existingWorkspace) {
      return existingWorkspace.id;
    }

    throw new Error(`daemon workspace is not open for path: ${normalizedWorktreePath}`);
  }

  async resolveId(input: unknown): Promise<string> {
    const record = asRecord(input);
    if (!record) {
      throw new Error("workspace input is required");
    }

    const workspaceId = readOptionalString(record.workspaceId);
    const workspaceWorktreePath = readOptionalString(record.workspaceWorktreePath);
    if (workspaceWorktreePath) {
      return await this.ensureIdByWorktreePath(workspaceWorktreePath, workspaceId);
    }

    const cwd = readOptionalString(record.cwd);
    if (cwd) {
      return await this.ensureIdByWorktreePath(cwd, workspaceId);
    }

    if (workspaceId) {
      return workspaceId;
    }

    throw new Error("workspaceId or workspaceWorktreePath is required");
  }

  async createWorkspace(input: WorkspaceCreateInput): Promise<WorkspaceCreateResponse> {
    const record = asRecord(input);
    const organizationId = readOptionalString(record?.organizationId);
    if (!organizationId) {
      throw new Error("organizationId is required");
    }
    const sourcePath = readOptionalString(record?.sourcePath);
    if (!sourcePath) {
      throw new Error("sourcePath is required");
    }
    const repoKey = readOptionalString(record?.repoKey);
    if (!repoKey) {
      throw new Error("repoKey is required");
    }
    const sourceBranch = readOptionalString(record?.sourceBranch) || "";
    if (!sourceBranch) {
      throw new Error("sourceBranch is required");
    }
    const targetBranch = readOptionalString(record?.targetBranch) || sourceBranch;
    const workspaceName = readOptionalString(record?.workspaceName) || targetBranch;
    const contextEnabled = readOptionalBoolean(record?.contextEnabled) ?? false;
    const setupHook = readOptionalString(record?.setupHook) || "";

    const createdWorkspace = asRecord(
      await this.invoke(
        "workspace.create",
        {
          organizationId,
          nodeId: readOptionalString(record?.nodeId) || undefined,
          localTaskId: readOptionalString(record?.localTaskId) || undefined,
          projectId: readOptionalString(record?.projectId) || "",
          repoKey,
          workspaceName,
          sourcePath,
          targetBranch,
          sourceBranch,
          contextEnabled,
          setupHook,
          taskRun: record?.taskRun,
        },
        WORKSPACE_CREATE_TIMEOUT_MS,
      ),
    );

    const createdWorktreePath = readOptionalString(createdWorkspace?.path) || "";
    const resolvedId = readOptionalString(createdWorkspace?.id) || "";
    if (createdWorktreePath && resolvedId) {
      this.workspaceIdByWorktreePath.set(createdWorktreePath, resolvedId);
    }

    return {
      workspaceId: resolvedId,
      projectId: readOptionalString(record?.projectId) || resolvedId,
      name: readOptionalString(createdWorkspace?.workspaceName) || workspaceName,
      sourceBranch,
      branch: readOptionalString(createdWorkspace?.branch) || targetBranch,
      worktreePath: createdWorktreePath,
      status: readOptionalString(createdWorkspace?.status) || "active",
      lifecycleScriptWarnings: Array.isArray(createdWorkspace?.lifecycleScriptWarnings)
        ? createdWorkspace.lifecycleScriptWarnings
        : [],
    };
  }

  async rename(workspaceId: string, name: string): Promise<void> {
    await this.invoke("workspace.rename", { workspaceId, name });
  }

  async syncContextLink(input: WorkspaceSyncContextLinkInput): Promise<WorkspaceSyncContextLinkResponse> {
    const record = asRecord(input);
    const repoKey = readOptionalString(record?.repoKey);
    const nonGit = readOptionalBoolean(record?.nonGit) ?? false;
    if (!repoKey && !nonGit) {
      throw new Error("repoKey is required");
    }
    const projectId = readOptionalString(record?.projectId);
    const enabled = readOptionalBoolean(record?.enabled) ?? false;
    const rawPaths = readOptionalStringArray(record?.worktreePaths) ?? [];
    const normalizedPaths = Array.from(
      new Set(
        rawPaths
          .map((path) => normalizeWorktreePath(path))
          .filter((path): path is string => typeof path === "string" && path.length > 0),
      ),
    );

    const result = (await this.invoke("workspace.syncContextLink", {
      repoKey: repoKey ?? "",
      projectId,
      nonGit,
      enabled,
      worktreePaths: normalizedPaths,
    })) as Partial<WorkspaceSyncContextLinkResponse> | null | undefined;

    return {
      updated: Array.isArray(result?.updated)
        ? result.updated.filter((item): item is string => typeof item === "string")
        : [],
      skipped: Array.isArray(result?.skipped)
        ? result.skipped.filter((item): item is string => typeof item === "string")
        : [],
      errors:
        result?.errors && typeof result.errors === "object"
          ? Object.fromEntries(Object.entries(result.errors).filter(([, value]) => typeof value === "string"))
          : {},
    };
  }

  async close(input: WorkspaceCloseExecutionInput): Promise<WorkspaceCloseExecutionResponse> {
    const record = asRecord(input);
    const workspaceId = await this.resolveId(input);
    const organizationId = readOptionalString(record?.organizationId);
    const projectId = readOptionalString(record?.projectId);
    const branch = readOptionalString(record?.branch);
    const removeBranch = readOptionalBoolean(record?.removeBranch) ?? false;
    const postHook = readOptionalString(record?.postHook) || "";
    return (await this.invoke("workspace.close", {
      workspaceId,
      organizationId,
      projectId,
      branch,
      removeBranch,
      forceWorktree: true,
      forceBranch: true,
      postHook,
    })) as WorkspaceCloseExecutionResponse;
  }

  /** Lists the pull requests the daemon recorded for one workspace, newest detection first. */
  async listPullRequests(workspaceId: string): Promise<DaemonWorkspacePullRequestRecord[]> {
    const scopedWorkspaceId = workspaceId.trim();
    if (!scopedWorkspaceId) {
      throw new Error("workspaceId is required");
    }

    const result = asRecord(await this.invoke("workspace.listPullRequests", { workspaceId: scopedWorkspaceId }));
    if (!Array.isArray(result?.pullRequests)) {
      return [];
    }
    return result.pullRequests.flatMap((candidate) => {
      const parsed = readDaemonWorkspacePullRequestRecord(candidate);
      return parsed ? [parsed] : [];
    });
  }

  async health(input: WorkspaceHealthInput): Promise<WorkspaceHealthOutput> {
    return (await this.invoke("workspace.health", input)) as WorkspaceHealthOutput;
  }

  async openProject(input: WorkspaceOpenProjectInput): Promise<WorkspaceOpenProjectOutput> {
    return (await this.invoke("workspace.openProject", input)) as WorkspaceOpenProjectOutput;
  }

  async closeProject(input: WorkspaceCloseProjectInput): Promise<WorkspaceCloseProjectOutput> {
    return (await this.invoke("workspace.closeProject", input)) as WorkspaceCloseProjectOutput;
  }

  async importLocalPath(input: { path: string; name?: string; organizationId?: string }): Promise<LocalPathImport> {
    const record = asRecord(input);
    const path = readOptionalString(record?.path);
    if (!path) {
      throw new Error("path is required");
    }

    const result = asRecord(
      await this.invoke("workspace.importLocalPath", {
        path,
        name: readOptionalString(record?.name),
        organizationId: readOptionalString(record?.organizationId),
      }),
    );
    if (readOptionalString(result?.kind) === "git") {
      return {
        kind: "git",
        remoteUrl: readOptionalString(result?.remoteUrl),
        currentBranch: readOptionalString(result?.currentBranch),
      };
    }
    const folder = readDaemonLocalFolder(result?.folder);
    if (readOptionalString(result?.kind) === "folder" && folder?.id) {
      return { kind: "folder", folder };
    }
    throw new Error("daemon workspace importLocalPath returned invalid response");
  }

  /** Lists daemon folders, scoped to `organizationId` when given (all folders otherwise). */
  async listLocalFolders(organizationId?: string): Promise<DaemonLocalFolder[]> {
    const scopedOrganizationId = organizationId?.trim();
    const result = scopedOrganizationId
      ? await this.invoke("workspace.listLocalFolders", { organizationId: scopedOrganizationId })
      : await this.invoke("workspace.listLocalFolders");
    if (!Array.isArray(result)) {
      return [];
    }

    const folders: DaemonLocalFolder[] = [];
    for (const candidate of result) {
      const parsed = readDaemonLocalFolder(candidate);
      if (parsed) {
        folders.push(parsed);
      }
    }
    return folders;
  }

  /** Assigns every legacy folder that has no organization to `organizationId`. */
  async adoptLocalFolders(organizationId: string): Promise<void> {
    const scopedOrganizationId = organizationId.trim();
    if (!scopedOrganizationId) {
      throw new Error("organizationId is required");
    }

    await this.invoke("workspace.adoptLocalFolders", { organizationId: scopedOrganizationId });
  }

  async deleteLocalFolder(input: { id: string }): Promise<void> {
    const folderId = (input.id || "").trim();
    if (!folderId) {
      throw new Error("id is required");
    }

    await this.invoke("workspace.deleteLocalFolder", { id: folderId });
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
