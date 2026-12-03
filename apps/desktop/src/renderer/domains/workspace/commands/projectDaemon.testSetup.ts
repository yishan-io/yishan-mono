// @vitest-environment jsdom

import { workspacePreference } from "@renderer/domains/preferences";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { afterEach, beforeEach, vi } from "vitest";
import { sessionStore } from "../../../domains/session/state/sessionStore";

const apiMocks = vi.hoisted(() => ({
  createProject: vi.fn(),
  deleteProject: vi.fn(),
  ensureProjectTaskPrefix: vi.fn(),
  promoteGitLocalProject: vi.fn(),
  updateProject: vi.fn(),
}));

const rpcMocks = vi.hoisted(() => ({
  listProjects: vi.fn(),
  workspaceList: vi.fn(async () => []),
  workspaceAdoptLocalFolders: vi.fn(async (_params?: unknown) => undefined),
  workspaceListLocalFolders: vi.fn(
    async () => [] as Array<Partial<import("@shared/contracts/generated/daemon").WorkspaceRecord> & { id: string }>,
  ),
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
    call: async (
      method: string,
      params?: { organizationId?: string; scope?: string; key?: string; value?: unknown },
    ) => {
      if (params?.key === "project.filter")
        return method === "preferences.get" ? { found: false } : { found: true, value: params.value };
      const handlers: Record<string, (params?: unknown) => unknown> = {
        "project.listWithWorkspaces": rpcMocks.listProjects,
        "project.create": apiMocks.createProject,
        "project.delete": apiMocks.deleteProject,
        "project.ensureTaskPrefix": apiMocks.ensureProjectTaskPrefix,
        "project.promoteGit": apiMocks.promoteGitLocalProject,
        "project.update": apiMocks.updateProject,
        list: rpcMocks.workspaceList,
        "workspace.listLocalFolders": rpcMocks.workspaceListLocalFolders,
        "workspace.adoptLocalFolders": rpcMocks.workspaceAdoptLocalFolders,
      };
      return await handlers[method]?.(params);
    },
  },
}));

const initialSessionStoreState = sessionStore.getState();

/** Seeds and reads project data in org-1 and restores the stores after each test. */
export function setupProjectDaemonTests() {
  // Project data is cached per session scope; seed and read within org-1.
  beforeEach(() => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    seedPreference(workspacePreference);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStore.setState(initialSessionStoreState, true);
    vi.clearAllMocks();
  });
}

export { apiMocks, rpcMocks };
