// @vitest-environment jsdom

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { chatStore } from "../../../domains/agent/state/chatStore";
import { tabStore } from "../../../domains/workbench/state/tabStore";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
let syncTabStoreWithWorkspace: typeof import("./workspaceTabSync").syncTabStoreWithWorkspace;

beforeAll(async () => {
  ({ syncTabStoreWithWorkspace } = await import("./workspaceTabSync"));
});

const initialTabStoreState = tabStore.getState();
const initialChatStoreState = chatStore.getState();

const removedWorkspace = {
  id: "workspace-1",
  repoId: "repo-1",
  name: "A",
  title: "A",
  summaryId: "",
  branch: "feature-a",
  sourceBranch: "main",
  worktreePath: "/tmp/a",
};

const retainedWorkspace = {
  id: "workspace-2",
  repoId: "repo-1",
  name: "B",
  title: "B",
  summaryId: "",
  branch: "feature-b",
  sourceBranch: "main",
  worktreePath: "/tmp/b",
};

afterEach(() => {
  tabStore.setState(initialTabStoreState, true);
  chatStore.setState(initialChatStoreState, true);
  vi.clearAllMocks();
});

describe("workspaceTabSync", () => {
  it("reconciles tab and chat state when workspaces are removed", async () => {
    workspaceSelectionStore.setState({ activeWorkspaceId: retainedWorkspace.id });
    seedWorkspaces([retainedWorkspace]);
    tabStore.setState({
      tabs: [
        {
          id: "tab-removed",
          workspaceId: removedWorkspace.id,
          title: "A",
          pinned: false,
          kind: "file",
          data: { path: "a.ts", isDirty: false, isTemporary: false },
        },
      ],
      selectedTabId: "",
      selectedTabIdByWorkspaceId: {},
    });

    const removeWorkspaceTaskCounts = vi.fn();
    chatStore.setState({ removeWorkspaceTaskCounts });

    await syncTabStoreWithWorkspace([removedWorkspace, retainedWorkspace]);

    expect(tabStore.getState().tabs).toHaveLength(0);
    expect(removeWorkspaceTaskCounts).toHaveBeenCalledWith([removedWorkspace.id]);
  });
});
