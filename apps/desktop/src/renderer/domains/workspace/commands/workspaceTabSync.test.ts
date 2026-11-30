// @vitest-environment jsdom

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const agentMocks = vi.hoisted(() => ({
  stopPiSession: vi.fn(),
  releasePiSession: vi.fn(),
  piStop: vi.fn(),
}));

vi.mock("../../../domains/agent/commands/agentChatCommands", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../domains/agent/commands/agentChatCommands")>();
  return { ...actual, stopPiSession: agentMocks.stopPiSession };
});

vi.mock("../../../domains/agent/runtime/agentSessionRuntime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../domains/agent/runtime/agentSessionRuntime")>();
  return { ...actual, releasePiSession: agentMocks.releasePiSession };
});

vi.mock("../../../domains/agent/daemon/daemonAgentProcedures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../domains/agent/daemon/daemonAgentProcedures")>()),
  stopPiSession: agentMocks.piStop,
}));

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

  it("releases every removed agent chat before removing tabs, without stopping Pi", async () => {
    const tabIdsVisibleWhenReleased: string[][] = [];
    agentMocks.releasePiSession.mockImplementation(() => {
      tabIdsVisibleWhenReleased.push(tabStore.getState().tabs.map((tab) => tab.id));
    });
    seedWorkspaces([retainedWorkspace]);
    tabStore.setState({
      tabs: [
        {
          id: "owner-tab",
          workspaceId: removedWorkspace.id,
          title: "Owner",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/a", sessionId: "owner-session" },
        },
        {
          id: "subagent-tab",
          workspaceId: removedWorkspace.id,
          title: "Subagent",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/a", sessionId: "child-session", sessionView: "subagent-detail" },
        },
        {
          id: "retained-tab",
          workspaceId: retainedWorkspace.id,
          title: "Retained",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/b", sessionId: "retained-session" },
        },
      ],
      selectedTabId: "owner-tab",
      selectedTabIdByWorkspaceId: {},
    });

    await syncTabStoreWithWorkspace([removedWorkspace, retainedWorkspace]);

    expect(agentMocks.releasePiSession).toHaveBeenCalledTimes(2);
    expect(agentMocks.releasePiSession).toHaveBeenCalledWith("owner-tab");
    expect(agentMocks.releasePiSession).toHaveBeenCalledWith("subagent-tab");
    expect(agentMocks.releasePiSession).not.toHaveBeenCalledWith("retained-tab");
    expect(agentMocks.stopPiSession).not.toHaveBeenCalled();
    expect(agentMocks.piStop).not.toHaveBeenCalled();
    expect(tabIdsVisibleWhenReleased).toEqual([
      ["owner-tab", "subagent-tab", "retained-tab"],
      ["owner-tab", "subagent-tab", "retained-tab"],
    ]);
    expect(tabStore.getState().tabs.map((tab) => tab.id)).toEqual(["retained-tab"]);
  });
});
