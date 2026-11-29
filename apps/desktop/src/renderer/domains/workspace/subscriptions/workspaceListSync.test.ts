import { chatStore } from "@renderer/domains/agent/state/chatStore";
import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { tabStore } from "@renderer/domains/workbench/state/tabStore";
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
let stop = () => {};

afterEach(() => {
  stop();
  tabStore.setState(initialTabs, true);
  chatStore.setState(initialChat, true);
  workspaceCreateProgressStore.setState(initialProgress, true);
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
});
