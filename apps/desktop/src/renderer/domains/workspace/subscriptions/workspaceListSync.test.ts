import { chatStore } from "@renderer/domains/agent/state/chatStore";
import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { tabStore } from "@renderer/domains/workbench/state/tabStore";
import { workbenchNavigationStore } from "@renderer/domains/workbench/state/workbenchNavigationStore";
import { afterEach, describe, expect, it, vi } from "vitest";
import { removeWorkspace } from "../commands/workspaceCaches";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { seedWorkspaces } from "../state/workspaceStore.testUtils";
import type { WorkspaceItem } from "../workspaceTypes";
import { startWorkspaceListSync } from "./workspaceListSync";

const workspace = (id: string, extra: Partial<WorkspaceItem> = {}): WorkspaceItem => ({
  id,
  projectId: "project-1",
  repoId: "project-1",
  name: id,
  title: id,
  summaryId: id,
  sourceBranch: "main",
  branch: id,
  ...extra,
});

const initialTabs = tabStore.getState();
const initialChat = chatStore.getState();
const initialProgress = workspaceCreateProgressStore.getState();
const initialNavigation = workbenchNavigationStore.getState();
let stop = () => {};

afterEach(() => {
  stop();
  tabStore.setState(initialTabs, true);
  chatStore.setState(initialChat, true);
  workspaceCreateProgressStore.setState(initialProgress, true);
  workbenchNavigationStore.setState(initialNavigation, true);
});

function spyOnCleanup() {
  const retainWorkspaceTabs = vi.fn().mockReturnValue([]);
  const removeWorkspaceTaskCounts = vi.fn();
  tabStore.setState({ retainWorkspaceTabs, resolveTabForWorkspace: vi.fn() });
  chatStore.setState({ removeWorkspaceTaskCounts });
  return { retainWorkspaceTabs, removeWorkspaceTaskCounts };
}

describe("startWorkspaceListSync", () => {
  it("waits for the first load, then keeps only the loaded workspaces' tabs", () => {
    const { retainWorkspaceTabs } = spyOnCleanup();
    stop = startWorkspaceListSync();

    // Projects alone are not the whole list yet: the folders are still loading.
    seedProjects([{ id: "project-1", name: "One" }]);
    expect(retainWorkspaceTabs).not.toHaveBeenCalled();

    seedWorkspaces([workspace("workspace-1")]);
    expect(retainWorkspaceTabs).toHaveBeenLastCalledWith(["workspace-1"], expect.anything());
  });

  it("cleans up after a workspace that disappears", () => {
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    const { retainWorkspaceTabs, removeWorkspaceTaskCounts } = spyOnCleanup();
    stop = startWorkspaceListSync();

    removeWorkspace("workspace-1");

    expect(retainWorkspaceTabs).toHaveBeenCalledTimes(1);
    expect(retainWorkspaceTabs).toHaveBeenCalledWith(["workspace-2"], expect.anything());
    expect(removeWorkspaceTaskCounts).toHaveBeenCalledWith(["workspace-1"]);
  });

  it("does nothing when the list is unchanged", () => {
    seedWorkspaces([workspace("workspace-1")]);
    const { retainWorkspaceTabs } = spyOnCleanup();
    stop = startWorkspaceListSync();

    seedWorkspaces([workspace("workspace-1")]);

    expect(retainWorkspaceTabs).not.toHaveBeenCalled();
  });

  it("clears the create progress of a workspace that became ready", () => {
    seedWorkspaces([workspace("workspace-1", { status: "provisioning" })]);
    workspaceCreateProgressStore.setState({
      progressByWorkspaceId: { "workspace-1": { workspaceId: "workspace-1" } as never },
    });
    spyOnCleanup();
    stop = startWorkspaceListSync();

    seedWorkspaces([workspace("workspace-1", { status: "active", worktreePath: "/tmp/workspace-1" })]);

    expect(workspaceCreateProgressStore.getState().progressByWorkspaceId["workspace-1"]).toBeUndefined();
  });

  it("moves the selection off a workspace that disappears, before its tabs are cleaned up", () => {
    seedProjects([{ id: "project-1", name: "One" }]);
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    workbenchNavigationStore.setState({ activeProjectId: "project-1", activeWorkspaceId: "workspace-2" });
    const { retainWorkspaceTabs } = spyOnCleanup();
    retainWorkspaceTabs.mockImplementation(() => {
      expect(workbenchNavigationStore.getState().activeWorkspaceId).toBe("workspace-1");
      return [];
    });
    stop = startWorkspaceListSync();

    removeWorkspace("workspace-2");

    expect(retainWorkspaceTabs).toHaveBeenCalledOnce();
    expect(workbenchNavigationStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
  });

  it("moves the selection off a project that is hidden, though no workspace changed", () => {
    seedProjects([
      { id: "project-1", name: "One" },
      { id: "project-2", name: "Two" },
    ]);
    seedWorkspaces([
      workspace("workspace-1"),
      workspace("workspace-2", { projectId: "project-2", repoId: "project-2" }),
    ]);
    workbenchNavigationStore.setState({ activeProjectId: "project-2", activeWorkspaceId: "workspace-2" });
    const { retainWorkspaceTabs } = spyOnCleanup();
    stop = startWorkspaceListSync();

    seedProjects(
      [
        { id: "project-1", name: "One" },
        { id: "project-2", name: "Two" },
      ],
      { visibleProjectIds: ["project-1"] },
    );

    expect(workbenchNavigationStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
    expect(retainWorkspaceTabs).not.toHaveBeenCalled();
  });
});
