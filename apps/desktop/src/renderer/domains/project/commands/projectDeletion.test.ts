import { getProjects } from "@renderer/domains/project";
import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
// @vitest-environment jsdom
import { sessionStore } from "@renderer/domains/session";
import { tabStore, workbenchNavigationStore } from "@renderer/domains/workbench";
import { getWorkspaces, startWorkspaceListSync } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { rendererQueryClient } from "@renderer/queryClient";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { projectStore } from "../state/projectStore";
import { deleteProject } from "./projectCommands";

const mocks = vi.hoisted(() => ({ projectRpc: vi.fn(), request: vi.fn() }));
vi.mock("@renderer/rpc/client", () => ({
  // Project mutations go to the daemon; route them to their own mock so the
  // other daemon calls keep their exact call lists.
  request: (method: string, ...args: unknown[]) =>
    method.startsWith("project.") && method !== "project.listWithWorkspaces"
      ? mocks.projectRpc(method, ...args)
      : mocks.request(method, ...args),
  subscribeConnectionStatus: vi.fn(() => vi.fn()),
}));
const initial = {
  project: projectStore.getState(),
  session: sessionStore.getState(),
  tabs: tabStore.getState(),
  navigation: workbenchNavigationStore.getState(),
};
let stopListSync = () => {};
beforeEach(() => {
  rendererQueryClient.clear();
  vi.resetAllMocks();
  sessionStore.setState({ selectedOrganizationId: "org", currentUserId: "actor", daemonId: "host" });
  seedProjects([
    { id: "project", name: "Missing", path: "/missing" },
    { id: "other", name: "Other" },
  ]);
  workbenchNavigationStore.getState().setActiveProjectId("project");
  workbenchNavigationStore.getState().setActiveWorkspaceId("primary");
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
      repoId: projectId,
      name: workspaceId,
      title: workspaceId,
      sourceBranch: "main",
      branch: "main",
      summaryId: workspaceId,
      worktreePath: "/missing",
    })),
  );
  tabStore.setState({
    tabs: ["primary", "child", "unrelated"].map((workspaceId) => ({
      id: `tab-${workspaceId}`,
      workspaceId,
      title: workspaceId,
      pinned: false,
      kind: "file" as const,
      data: { path: "file.ts", isDirty: false, isTemporary: false },
    })),
    selectedTabId: "",
    selectedTabIdByWorkspaceId: {},
  });
  stopListSync = startWorkspaceListSync();
});
afterEach(() => {
  stopListSync();
  projectStore.setState(initial.project, true);
  sessionStore.setState(initial.session, true);
  tabStore.setState(initial.tabs, true);
  workbenchNavigationStore.setState(initial.navigation, true);
  localStorage.clear();
});
it("deletes stable IDs without a directory/RPC prerequisite, then removes only owned records and tabs", async () => {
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
  expect(tabStore.getState().tabs.map((tab) => tab.workspaceId)).toEqual(["unrelated"]);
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
  "deletion reconciles active selection %s / %s without creating orphan tabs",
  async (activeProjectId, activeWorkspaceId, expectedProjectId, expectedWorkspaceId) => {
    let finish!: () => void;
    mocks.projectRpc.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const deleting = deleteProject("project");
    workbenchNavigationStore.getState().setActiveProjectId(activeProjectId);
    workbenchNavigationStore.getState().setActiveWorkspaceId(activeWorkspaceId);
    finish();
    await deleting;
    expect(workbenchNavigationStore.getState().activeProjectId).toBe(expectedProjectId);
    expect(workbenchNavigationStore.getState().activeWorkspaceId).toBe(expectedWorkspaceId);
    expect(tabStore.getState().tabs.map((tab) => tab.workspaceId)).toEqual(["unrelated"]);
    expect(mocks.request).not.toHaveBeenCalled();
  },
);
it("retains all records on API rejection", async () => {
  mocks.projectRpc.mockRejectedValueOnce(new Error("offline"));
  await expect(deleteProject("project")).rejects.toThrow("offline");
  expect(getProjects()).toHaveLength(2);
  expect(getWorkspaces()).toHaveLength(3);
  expect(tabStore.getState().tabs).toHaveLength(3);
  expect(workbenchNavigationStore.getState().activeProjectId).toBe("project");
  expect(workbenchNavigationStore.getState().activeWorkspaceId).toBe("primary");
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
    expect(workbenchNavigationStore.getState().activeProjectId).toBe("project");
    expect(workbenchNavigationStore.getState().activeWorkspaceId).toBe("primary");
    expect(mocks.request).not.toHaveBeenCalled();
  },
);
