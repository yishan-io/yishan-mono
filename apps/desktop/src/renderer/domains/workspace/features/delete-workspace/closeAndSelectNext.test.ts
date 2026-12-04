// @vitest-environment jsdom

import { initI18n } from "@renderer/i18n";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedProjects, seedWorkspaces } from "../../queries/workspaceData.testUtils";
import { getWorkspaces } from "../../queries/workspaceLookups";
import { workspaceStore } from "../../state/workspaceStore";
import { followWorkspaceListChanges } from "../../subscriptions/workspaceListSync.testUtils";
import { closeAndSelectNext } from "./closeAndSelectNext";

const mocks = vi.hoisted(() => ({ close: vi.fn(), showToast: vi.fn(), refresh: vi.fn(async () => undefined) }));

vi.mock("@renderer/toast/toastStore", () => ({ showToast: mocks.showToast }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "workspace.close": mocks.close });
});
vi.mock("../../queries/workspaceCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../queries/workspaceCache")>()),
  refreshWorkspaceLists: mocks.refresh,
}));

const initialWorkspaceState = workspaceStore.getState();

beforeAll(async () => {
  await initI18n();
});

beforeEach(() => {
  seedProjects([{ id: "project-a" }, { id: "project-b" }]);
  seedWorkspaces([
    { id: "a", projectId: "project-a", name: "Workspace A", kind: "worktree" },
    { id: "b", projectId: "project-b", name: "Workspace B", kind: "worktree" },
    { id: "folder", projectId: "local-folder", name: "Folder", kind: "folder" },
  ]);
  mocks.close.mockResolvedValue({});
});

afterEach(() => {
  workspaceStore.setState(initialWorkspaceState, true);
  vi.clearAllMocks();
});

const select = (workspaceId: string, projectId: string) =>
  workspaceStore.setState({ activeWorkspaceId: workspaceId, activeProjectId: projectId });
const selection = () => {
  const { activeWorkspaceId, activeProjectId } = workspaceStore.getState();
  return [activeWorkspaceId, activeProjectId];
};

const listedIds = () => getWorkspaces().map((workspace) => workspace.id);

describe("closeWorkspace", () => {
  it.each(["a", "folder"])("removes %s from the list before the daemon answers", (id) => {
    mocks.close.mockReturnValue(new Promise(() => {}));
    closeAndSelectNext(id);
    expect(listedIds()).not.toContain(id);
    expect(mocks.close).toHaveBeenCalledWith({
      workspaceId: id,
      removeBranch: false,
      forceWorktree: true,
      forceBranch: true,
    });
  });

  it("passes on whether to remove the branch", () => {
    closeAndSelectNext("a", { removeBranch: true });
    expect(mocks.close).toHaveBeenCalledWith(expect.objectContaining({ removeBranch: true }));
  });

  it("does nothing for an unknown workspace", () => {
    closeAndSelectNext("missing");
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("shows a refused close and lists the workspace again", async () => {
    mocks.close.mockRejectedValue(new Error("server unavailable"));
    closeAndSelectNext("a");
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce());
    expect(mocks.showToast).toHaveBeenCalledWith({
      severity: "error",
      title: "Failed to close workspace",
      message: 'Workspace "Workspace A" was not closed. Try closing it again. server unavailable',
    });
  });

  it.each([
    ["the previous workspace", "b", "project-b", ["a", "project-a"]],
    ["the next one after the first", "a", "project-a", ["b", "project-b"]],
    ["a workspace after a folder", "folder", "local-folder", ["b", "project-b"]],
  ])("selects %s", (_name, id, projectId, expected) => {
    followWorkspaceListChanges();
    select(id, projectId);
    closeAndSelectNext(id);
    expect(selection()).toEqual(expected);
    expect(workspaceStore.getState().activation.id).toBe(expected[0]);
  });

  it("keeps the selection when another workspace closes", () => {
    followWorkspaceListChanges();
    select("a", "project-a");
    closeAndSelectNext("b");
    expect(selection()).toEqual(["a", "project-a"]);
  });

  it("selects no workspace after the last one", () => {
    seedWorkspaces([{ id: "a", projectId: "project-a", kind: "worktree" }]);
    followWorkspaceListChanges();
    select("a", "project-a");
    closeAndSelectNext("a");
    expect(selection()).toEqual(["", "project-a"]);
  });
});
