// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { seedProjects, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { getProjects } from "../queries/projectLookups";
import { getWorkspaces } from "../queries/workspaceLookups";
import { workspaceStore } from "../state/workspaceStore";
import { startWorkspaceListSync } from "../subscriptions/workspaceListSync";
import { deleteProject } from "./projectMutations";

const mocks = vi.hoisted(() => ({ projectRpc: vi.fn(), request: vi.fn() }));
vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    // Project mutations go to the daemon; route them to their own mock so the
    // other daemon calls keep their exact call lists.
    call: (method: string, ...args: unknown[]) =>
      method.startsWith("project.") && method !== "project.listWithWorkspaces"
        ? mocks.projectRpc(method, ...args)
        : mocks.request(method, ...args),
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
  },
}));

const initial = {
  session: sessionStore.getState(),
  navigation: workspaceStore.getState(),
};

let stopListSync = () => {};
beforeEach(() => {
  rendererQueryClient.clear();
  vi.resetAllMocks();
  sessionStore.setState({ daemonId: "host" });
  seedProjects([
    { id: "project", name: "Missing" },
    { id: "other", name: "Other" },
  ]);
  workspaceStore.getState().setSelection({ projectId: "project" });
  workspaceStore.getState().setSelection({ workspaceId: "primary" });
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
  sessionStore.setState(initial.session, true);
  workspaceStore.setState(initial.navigation, true);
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
  await vi.waitFor(() => expect(mocks.projectRpc).toHaveBeenCalledWith("project.delete", { projectId: "project" }));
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
    workspaceStore.getState().setSelection({ projectId: activeProjectId });
    workspaceStore.getState().setSelection({ workspaceId: activeWorkspaceId });
    finish();
    await deleting;
    expect(workspaceStore.getState().activeProjectId).toBe(expectedProjectId);
    expect(workspaceStore.getState().activeWorkspaceId).toBe(expectedWorkspaceId);
    expect(mocks.request).not.toHaveBeenCalled();
  },
);
it("retains all records on API rejection", async () => {
  mocks.projectRpc.mockRejectedValueOnce(new Error("offline"));
  await expect(deleteProject("project")).rejects.toThrow("offline");
  expect(getProjects()).toHaveLength(2);
  expect(getWorkspaces()).toHaveLength(3);
  expect(workspaceStore.getState().activeProjectId).toBe("project");
  expect(workspaceStore.getState().activeWorkspaceId).toBe("primary");
});
it.each(["", "   "])("rejects blank ID %j without local success", async (id) => {
  await expect(deleteProject(id)).rejects.toThrow();
  expect(mocks.projectRpc).not.toHaveBeenCalled();
  expect(getProjects()).toHaveLength(2);
});
it("protects new scope after the daemon changes away and back", async () => {
  let finish!: () => void;
  mocks.projectRpc.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const deleting = deleteProject("project");
  const original = sessionStore.getState().daemonId;
  sessionStore.setState({ daemonId: "new-scope" });
  sessionStore.setState({ daemonId: original });
  finish();
  await deleting;
  expect(getProjects()).toHaveLength(2);
  expect(getWorkspaces()).toHaveLength(3);
  expect(workspaceStore.getState().activeProjectId).toBe("project");
  expect(workspaceStore.getState().activeWorkspaceId).toBe("primary");
  expect(mocks.request).not.toHaveBeenCalled();
});
