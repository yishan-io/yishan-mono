// @vitest-environment jsdom

import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { afterEach, beforeEach, vi } from "vitest";
import { sessionStore } from "../../session/state/sessionStore";
import { workspacePreference } from "./workspacePreference";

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
  workspaceListLocalFolders: vi.fn(
    async () => [] as Array<Partial<import("@shared/contracts/generated/daemon").WorkspaceRecord> & { id: string }>,
  ),
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
    call: async (method: string, params?: { scope?: string; key?: string; value?: unknown }) => {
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
      };
      return await handlers[method]?.(params);
    },
  },
}));

const initialSessionStoreState = sessionStore.getState();

/** Seeds and reads project data of daemon-1 and restores the stores after each test. */
export function setupProjectDaemonTests() {
  // Project data is cached per session scope; seed and read within daemon-1.
  beforeEach(() => {
    sessionStore.setState({ daemonId: "daemon-1" });
    seedPreference(workspacePreference);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStore.setState(initialSessionStoreState, true);
    vi.clearAllMocks();
  });
}

export { apiMocks, rpcMocks };
