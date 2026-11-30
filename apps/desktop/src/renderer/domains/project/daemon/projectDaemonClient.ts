import { type DaemonRequest, PreferencesClient, request } from "@renderer/rpc";
import type { ProjectCommandRecord, ProjectRecord, ProjectWithWorkspacesRecord } from "../api/types";

/** Left-pane project order/fold state (order hints; missing ids are last). */
export type ProjectListModePreference = {
  foldedProjectIds: string[];
};

/**
 * One org's persisted left-pane fold state, versioned for forward
 * compatibility. Project and workspace order live on the daemon rows.
 */
export type ProjectListPreference = {
  version: number;
  by_project: ProjectListModePreference;
};

/** `project.create` parameters. */
export type ProjectCreateInput = {
  organizationId: string;
  name: string;
  taskPrefix: string;
  sourceTypeHint?: "unknown" | "git-local" | "git";
  repoUrl?: string;
  localPath?: string;
  contextEnabled?: boolean;
  icon?: string;
  color?: string;
};

/** `project.update` parameters; omitted fields are kept. */
export type ProjectUpdateInput = {
  organizationId: string;
  projectId: string;
  localPath?: string;
  name?: string;
  icon?: string;
  color?: string;
  setupScript?: string;
  postScript?: string;
  commands?: ProjectCommandRecord[];
  contextEnabled?: boolean;
  hidden?: boolean;
};

const EMPTY_LIST_PREFERENCE: ProjectListPreference = { version: 1, by_project: { foldedProjectIds: [] } };

/** Project namespace methods for the daemon RPC client. Inputs and results are trusted as typed. */
export class DaemonProjectClient {
  private readonly preferences: PreferencesClient;

  constructor(private readonly invoke: DaemonRequest) {
    this.preferences = new PreferencesClient(invoke);
  }

  listByOrg(organizationId: string): Promise<ProjectWithWorkspacesRecord[]> {
    return this.invoke("project.listWithWorkspaces", { organizationId });
  }

  async getListPreferences(organizationId: string): Promise<ProjectListPreference> {
    // The daemon stores the value as opaque JSON, so its shape is not guaranteed: a value a
    // previous version wrote, or null, falls back to the empty preference.
    const response = await this.preferences.get<Partial<ProjectListPreference> | null>(
      organizationId,
      "project.navigator",
    );
    const foldedProjectIds = response.found ? response.value?.by_project?.foldedProjectIds : undefined;
    if (!Array.isArray(foldedProjectIds)) return EMPTY_LIST_PREFERENCE;
    return { version: 1, by_project: { foldedProjectIds: foldedProjectIds.filter((id) => typeof id === "string") } };
  }

  async setListPreferences(organizationId: string, preferences: ProjectListPreference): Promise<ProjectListPreference> {
    const response = await this.preferences.set(organizationId, "project.navigator", preferences);
    return response.value;
  }

  async reorder(organizationId: string, projectIds: string[]): Promise<void> {
    await this.invoke("project.reorder", { organizationId, projectIds });
  }

  async reorderWorkspaces(workspaceIds: string[]): Promise<void> {
    await this.invoke("project.reorderWorkspaces", { workspaceIds });
  }

  /** Creates one daemon-owned project; a local path also records this host's primary workspace. */
  create(input: ProjectCreateInput): Promise<ProjectWithWorkspacesRecord> {
    return this.invoke("project.create", input);
  }

  /** Updates project configuration; `localPath` moves this host's primary workspace. */
  update(input: ProjectUpdateInput): Promise<ProjectRecord> {
    return this.invoke("project.update", input);
  }

  async delete(organizationId: string, projectId: string): Promise<void> {
    await this.invoke("project.delete", { organizationId, projectId });
  }

  promoteGit(organizationId: string, projectId: string, remoteUrl: string): Promise<ProjectRecord> {
    return this.invoke("project.promoteGit", { organizationId, projectId, remoteUrl });
  }

  ensureTaskPrefix(organizationId: string, projectId: string): Promise<ProjectRecord> {
    return this.invoke("project.ensureTaskPrefix", { organizationId, projectId });
  }
}

let cachedProjectRpc: DaemonProjectClient | null = null;

/**
 * Lazily resolves the project Domain RPC adapter over the root transport
 * (dependency direction: Domain RPC adapter → root RPC transport).
 */
export async function getProjectRpc(): Promise<DaemonProjectClient> {
  if (!cachedProjectRpc) {
    cachedProjectRpc = new DaemonProjectClient(request);
  }
  return cachedProjectRpc;
}

/** Loads one organization's projects with their workspaces from the daemon. */
export async function listProjectsByOrg(organizationId: string): Promise<ProjectWithWorkspacesRecord[]> {
  const projectRpc = await getProjectRpc();
  return await projectRpc.listByOrg(organizationId);
}

/** Creates one daemon-owned project (the daemon mirrors it to api-service). */
export async function createProject(
  organizationId: string,
  input: {
    name: string;
    taskPrefix: string;
    sourceTypeHint?: "unknown" | "git-local" | "git";
    repoUrl?: string;
    localPath?: string;
    contextEnabled?: boolean;
    icon?: string;
    color?: string;
  },
): Promise<ProjectWithWorkspacesRecord> {
  const projectRpc = await getProjectRpc();
  return await projectRpc.create({ organizationId, ...input });
}

/** Ensures one legacy project's immutable task prefix. */
export async function ensureProjectTaskPrefix(organizationId: string, projectId: string): Promise<ProjectRecord> {
  const projectRpc = await getProjectRpc();
  return await projectRpc.ensureTaskPrefix(organizationId, projectId);
}

/** Promotes one git-local project with its origin remote. */
export async function promoteGitLocalProject(
  organizationId: string,
  projectId: string,
  remoteUrl: string,
): Promise<ProjectRecord> {
  const projectRpc = await getProjectRpc();
  return await projectRpc.promoteGit(organizationId, projectId, remoteUrl);
}

/** Deletes one project. */
export async function deleteProject(organizationId: string, projectId: string): Promise<void> {
  const projectRpc = await getProjectRpc();
  await projectRpc.delete(organizationId, projectId);
}

/** Updates one project's configuration; `localPath` moves this host's primary workspace. */
export async function updateProject(
  organizationId: string,
  projectId: string,
  input: {
    localPath?: string;
    name?: string;
    icon?: string;
    color?: string;
    setupScript?: string;
    postScript?: string;
    commands?: ProjectCommandRecord[];
    contextEnabled?: boolean;
    hidden?: boolean;
  },
): Promise<ProjectRecord> {
  const projectRpc = await getProjectRpc();
  return await projectRpc.update({ organizationId, projectId, ...input });
}

/** Stores the organization's project order on the daemon. */
export async function saveProjectOrder(organizationId: string, projectIds: string[]): Promise<void> {
  const projectRpc = await getProjectRpc();
  await projectRpc.reorder(organizationId, projectIds);
}

/** Stores the order of one project's (or the folder group's) workspaces on the daemon. */
export async function saveWorkspaceOrder(workspaceIds: string[]): Promise<void> {
  const projectRpc = await getProjectRpc();
  await projectRpc.reorderWorkspaces(workspaceIds);
}

/** Loads one organization's project-list fold preferences from the daemon. */
export async function getProjectListPreferences(organizationId: string): Promise<ProjectListPreference> {
  const projectRpc = await getProjectRpc();
  return projectRpc.getListPreferences(organizationId);
}

/** Persists one organization's project-list order/fold preferences to the daemon. */
export async function setProjectListPreferences(
  organizationId: string,
  preferences: ProjectListPreference,
): Promise<ProjectListPreference> {
  const projectRpc = await getProjectRpc();
  return projectRpc.setListPreferences(organizationId, preferences);
}

/** Reads the default workspace worktree location from backend app settings. */
export async function getDefaultWorktreeLocation(): Promise<string> {
  const response = await request<{ worktreePath: string }>("app.getDefaultWorktreeLocation", {});
  return response.worktreePath;
}
