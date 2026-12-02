import { sessionStore } from "@renderer/domains/session";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { rendererQueryClient } from "@renderer/queryClient";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import { getProjects } from "../state/projectLookups";
import { projectStore } from "../state/projectStore";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { startWorkspaceListSync } from "../subscriptions/workspaceListSync";
import { deleteProject } from "./projectCommands";

const mocks = vi.hoisted(() => ({ projectRpc: vi.fn(), request: vi.fn() }));
vi.mock("@renderer/rpc/client", async () =>
  (await import("@renderer/rpc/clientMock.testUtils")).withTypedCall({
    // Project mutations go to the daemon; route them to their own mock so the
    // other daemon calls keep their exact call lists.
    request: (method: string, ...args: unknown[]) =>
      method.startsWith("project.") && method !== "project.listWithWorkspaces"
        ? mocks.projectRpc(method, ...args)
        : mocks.request(method, ...args),
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
  }),
);
const initial = {
  project: projectStore.getState(),
  session: sessionStore.getState(),
  navigation: workspaceSelectionStore.getState(),
};

let stopListSync = () => {};
beforeEach(() => {
  rendererQueryClient.clear();
  vi.resetAllMocks();
  sessionStore.setState({ selectedOrganizationId: "org", currentUserId: "actor", daemonId: "host" });
  seedProjects([
    { id: "project", name: "Missing" },
    { id: "other", name: "Other" },
  ]);
  workspaceSelectionStore.getState().setActiveProjectId("project");
  workspaceSelectionStore.getState().setActiveWorkspaceId("primary");
  seedWorkspaces(
    (
      [
        ["primary", "project"],
        ["child", "project"],
        ["unrelated", "other"],
      ] as const
    ).map(([workspaceId, projectId]) => ({
      id: workspaceId,
      projectId,
      name: workspaceId,
      sourceBranch: "main",
      branch: "main",
      localPath: "/missing",
    })),
  );
  stopListSync = startWorkspaceListSync();
});
afterEach(() => {
  stopListSync();
  projectStore.setState(initial.project, true);
  sessionStore.setState(initial.session, true);
  workspaceSelectionStore.setState(initial.navigation, true);
  localStorage.clear();
});
it("deletes stable IDs without a directory/RPC prerequisite, then removes only owned records", async () => {
  let finish!: () => void;
  mocks.projectRpc.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const deleting = deleteProject("project");
  await vi.waitFor(() =>
    expect(mocks.projectRpc).toHaveBeenCalledWith("project.delete", { organizationId: "org", projectId: "project" }),
  );
  expect(getWorkspaces()).toHaveLength(3);
  expect(getProjects()).toHaveLength(2);
  finish();
  await deleting;
  expect(getProjects().map((project) => project.id)).toEqual(["other"]);
  expect(getWorkspaces().map((workspace) => workspace.id)).toEqual(["unrelated"]);
  expect(mocks.request).not.toHaveBeenCalled();
});

// Whatever was selected, the selection moves to the first shown project and
// its workspace once the deleted project's records are gone.
it.each([
  ["project", "primary", "other", "unrelated"],
  ["other", "unrelated", "other", "unrelated"],
  ["project", "unrelated", "other", "unrelated"],
  ["other", "child", "other", "unrelated"],
])(
  "deletion reconciles active selection %s / %s ",
  async (activeProjectId, activeWorkspaceId, expectedProjectId, expectedWorkspaceId) => {
    let finish!: () => void;
    mocks.projectRpc.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const deleting = deleteProject("project");
    workspaceSelectionStore.getState().setActiveProjectId(activeProjectId);
    workspaceSelectionStore.getState().setActiveWorkspaceId(activeWorkspaceId);
    finish();
    await deleting;
    expect(workspaceSelectionStore.getState().activeProjectId).toBe(expectedProjectId);
    expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe(expectedWorkspaceId);
    expect(mocks.request).not.toHaveBeenCalled();
  },
);
it("retains all records on API rejection", async () => {
  mocks.projectRpc.mockRejectedValueOnce(new Error("offline"));
  await expect(deleteProject("project")).rejects.toThrow("offline");
  expect(getProjects()).toHaveLength(2);
  expect(getWorkspaces()).toHaveLength(3);
  expect(workspaceSelectionStore.getState().activeProjectId).toBe("project");
  expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe("primary");
});
it.each(["", "   "])("rejects blank ID %j without local success", async (id) => {
  await expect(deleteProject(id)).rejects.toThrow();
  expect(mocks.projectRpc).not.toHaveBeenCalled();
  expect(getProjects()).toHaveLength(2);
});
it("rejects a missing organization", async () => {
  const organizationId = sessionStore.getState().selectedOrganizationId;
  sessionStore.setState({ selectedOrganizationId: "" });
  await expect(deleteProject("project")).rejects.toThrow();
  expect(mocks.projectRpc).not.toHaveBeenCalled();
  sessionStore.setState({ selectedOrganizationId: organizationId });
  expect(getProjects()).toHaveLength(2);
});
it.each(["currentUserId", "selectedOrganizationId", "daemonId"] as const)(
  "protects new scope after %s changes away and back",
  async (key) => {
    let finish!: () => void;
    mocks.projectRpc.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const deleting = deleteProject("project");
    const original = sessionStore.getState()[key];
    sessionStore.setState({ [key]: "new-scope" });
    sessionStore.setState({ [key]: original });
    finish();
    await deleting;
    expect(getProjects()).toHaveLength(2);
    expect(getWorkspaces()).toHaveLength(3);
    expect(workspaceSelectionStore.getState().activeProjectId).toBe("project");
    expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe("primary");
    expect(mocks.request).not.toHaveBeenCalled();
  },
);
