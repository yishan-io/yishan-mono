// @vitest-environment jsdom

import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { followWorkspaceListChanges } from "@renderer/domains/workspace/subscriptions/workspaceListSync.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatStore } from "../../../domains/agent/state/chatStore";
import { tabStore } from "../../../domains/workbench/state/tabStore";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { removeWorkspace } from "./workspaceCaches";
import { closeWorkspace, deleteLocalFolder } from "./workspaceCommands";

const rpcMocks = vi.hoisted(() => ({
  closeWorkspace: vi.fn(),
  deleteLocalFolder: vi.fn(async () => undefined),
  enqueueWorkspaceErrorNotice: vi.fn(),
  enqueueWorkspaceLifecycleWarnings: vi.fn(),
}));

vi.mock("../../../domains/workspace/state/workspaceLifecycleNoticeStore", () => ({
  enqueueWorkspaceErrorNotice: rpcMocks.enqueueWorkspaceErrorNotice,
  enqueueWorkspaceLifecycleWarnings: rpcMocks.enqueueWorkspaceLifecycleWarnings,
}));

vi.mock("@renderer/rpc", () => ({
  subscribeConnectionStatus: vi.fn(() => vi.fn()),
}));

vi.mock("../../../domains/workspace/daemon/daemonWorkspaceClient", () => ({
  getWorkspaceRpc: () =>
    Promise.resolve({
      close: rpcMocks.closeWorkspace,
      deleteLocalFolder: rpcMocks.deleteLocalFolder,
    }),
}));

const initialTabStoreState = tabStore.getState();
const initialChatStoreState = chatStore.getState();
const initialSelectionState = workspaceSelectionStore.getState();

// The workspaces' projects are shown, so the selection may stay on them.
beforeEach(() => {
  seedProjects(
    [
      "project-1",
      "project-a",
      "project-active",
      "project-b",
      "project-closing",
      "project-managed",
      "project-other",
      "project-replacement",
    ].map((id) => ({ id, name: id })),
  );
});

afterEach(() => {
  tabStore.setState(initialTabStoreState, true);
  chatStore.setState(initialChatStoreState, true);
  workspaceSelectionStore.setState(initialSelectionState, true);
  vi.clearAllMocks();
});

// The close selection follows the navigator order; each test sets it.
const navigatorOrder = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("../state/workspaceOrder", () => ({ getNavigatorWorkspaceIds: () => navigatorOrder.ids }));

describe("workspace close selection", () => {
  it("activates the ordered managed predecessor before resolving tabs after an active close", async () => {
    const resolveTabForWorkspace = vi.fn();
    tabStore.setState({ resolveTabForWorkspace });
    seedWorkspaces([
      {
        id: "workspace-a",
        projectId: "project-a",
        repoId: "project-a",
        name: "Workspace A",
        title: "Workspace A",
        summaryId: "workspace-a",
        sourceBranch: "main",
        branch: "feature-a",
      },
      {
        id: "workspace-b",
        projectId: "project-b",
        repoId: "project-b",
        name: "Workspace B",
        title: "Workspace B",
        summaryId: "workspace-b",
        sourceBranch: "main",
        branch: "feature-b",
      },
    ]);
    navigatorOrder.ids = ["workspace-a", "workspace-b"];
    workspaceSelectionStore.setState({ activeWorkspaceId: "workspace-b", activeProjectId: "project-b" });

    followWorkspaceListChanges();
    await closeWorkspace("workspace-b");
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "workspace-a",
      activeProjectId: "project-a",
    });
    // The replacement is activated (the shell shows its tab), then the closed workspace's tabs are resolved.
    expect(workspaceSelectionStore.getState().activation.id).toBe("workspace-a");
    expect(resolveTabForWorkspace).toHaveBeenCalledExactlyOnceWith("workspace-a");
  });

  it("activates a managed replacement with its project after closing an active folder", async () => {
    const resolveTabForWorkspace = vi.fn();
    tabStore.setState({ resolveTabForWorkspace });
    seedWorkspaces([
      {
        id: "workspace-managed",
        projectId: "project-managed",
        repoId: "project-managed",
        name: "Managed workspace",
        title: "Managed workspace",
        summaryId: "workspace-managed",
        sourceBranch: "main",
        branch: "feature-managed",
      },
      {
        id: "folder-1",
        projectId: "local-folder",
        repoId: "folder-1",
        name: "Folder 1",
        title: "Folder 1",
        summaryId: "folder-1",
        sourceBranch: "",
        branch: "",
        kind: "folder",
      },
    ]);
    navigatorOrder.ids = ["workspace-managed", "folder-1"];
    workspaceSelectionStore.setState({ activeWorkspaceId: "folder-1", activeProjectId: "local-folder" });

    followWorkspaceListChanges();
    await closeWorkspace("folder-1");

    await vi.waitFor(() => {
      expect(workspaceSelectionStore.getState()).toMatchObject({
        activeWorkspaceId: "workspace-managed",
        activeProjectId: "project-managed",
      });
    });
    // The replacement is activated (the shell shows its tab), then the closed workspace's tabs are resolved.
    expect(workspaceSelectionStore.getState().activation.id).toBe("workspace-managed");
    expect(resolveTabForWorkspace).toHaveBeenCalledExactlyOnceWith("workspace-managed");
  });

  it("preserves Workbench context when closing a non-active managed workspace", async () => {
    const resolveTabForWorkspace = vi.fn();
    tabStore.setState({ resolveTabForWorkspace });
    seedWorkspaces([
      {
        id: "workspace-active",
        projectId: "project-active",
        repoId: "project-active",
        name: "Active workspace",
        title: "Active workspace",
        summaryId: "workspace-active",
        sourceBranch: "main",
        branch: "feature-active",
      },
      {
        id: "workspace-closing",
        projectId: "project-closing",
        repoId: "project-closing",
        name: "Closing workspace",
        title: "Closing workspace",
        summaryId: "workspace-closing",
        sourceBranch: "main",
        branch: "feature-closing",
      },
    ]);
    navigatorOrder.ids = ["workspace-active", "workspace-closing"];
    workspaceSelectionStore.setState({ activeWorkspaceId: "workspace-active", activeProjectId: "project-active" });

    followWorkspaceListChanges();
    await closeWorkspace("workspace-closing");
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "workspace-active",
      activeProjectId: "project-active",
    });
    expect(resolveTabForWorkspace).toHaveBeenLastCalledWith("workspace-active");
  });

  it("clears only the active workspace when closing the last active workspace", async () => {
    const resolveTabForWorkspace = vi.fn();
    tabStore.setState({ resolveTabForWorkspace });
    seedWorkspaces([
      {
        id: "workspace-1",
        projectId: "project-1",
        repoId: "project-1",
        name: "Workspace 1",
        title: "Workspace 1",
        summaryId: "workspace-1",
        sourceBranch: "main",
        branch: "feature-1",
      },
    ]);
    navigatorOrder.ids = ["workspace-1"];
    workspaceSelectionStore.setState({ activeWorkspaceId: "workspace-1", activeProjectId: "project-1" });

    followWorkspaceListChanges();
    await closeWorkspace("workspace-1");
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "",
      activeProjectId: "project-1",
    });
    expect(resolveTabForWorkspace).toHaveBeenLastCalledWith("");
  });

  it("preserves a new selection made while deleting an initially active folder", async () => {
    let resolveDaemonDelete: (() => void) | undefined;
    rpcMocks.deleteLocalFolder.mockReturnValueOnce(
      new Promise<undefined>((resolve) => {
        resolveDaemonDelete = () => resolve(undefined);
      }),
    );
    const resolveTabForWorkspace = vi.fn();
    tabStore.setState({ resolveTabForWorkspace });
    seedWorkspaces([
      {
        id: "workspace-replacement",
        projectId: "project-replacement",
        repoId: "project-replacement",
        name: "Replacement workspace",
        title: "Replacement workspace",
        summaryId: "workspace-replacement",
        sourceBranch: "main",
        branch: "feature-replacement",
      },
      {
        id: "workspace-other",
        projectId: "project-other",
        repoId: "project-other",
        name: "Other workspace",
        title: "Other workspace",
        summaryId: "workspace-other",
        sourceBranch: "main",
        branch: "feature-other",
      },
      {
        id: "folder-1",
        projectId: "local-folder",
        repoId: "folder-1",
        name: "Folder 1",
        title: "Folder 1",
        summaryId: "folder-1",
        sourceBranch: "",
        branch: "",
        kind: "folder",
      },
    ]);
    navigatorOrder.ids = ["workspace-replacement", "folder-1", "workspace-other"];
    workspaceSelectionStore.setState({ activeWorkspaceId: "folder-1", activeProjectId: "local-folder" });

    followWorkspaceListChanges();
    const deletion = deleteLocalFolder("folder-1");
    await vi.waitFor(() => expect(rpcMocks.deleteLocalFolder).toHaveBeenCalledWith({ id: "folder-1" }));
    workspaceSelectionStore.setState({ activeWorkspaceId: "workspace-other", activeProjectId: "project-other" });
    resolveDaemonDelete?.();
    await deletion;
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "workspace-other",
      activeProjectId: "project-other",
    });
    expect(resolveTabForWorkspace).toHaveBeenLastCalledWith("workspace-other");
  });

  it("selects a replacement when a folder becomes active while deletion is pending", async () => {
    let resolveDaemonDelete: (() => void) | undefined;
    rpcMocks.deleteLocalFolder.mockReturnValueOnce(
      new Promise<undefined>((resolve) => {
        resolveDaemonDelete = () => resolve(undefined);
      }),
    );
    const resolveTabForWorkspace = vi.fn();
    tabStore.setState({ resolveTabForWorkspace });
    seedWorkspaces([
      {
        id: "workspace-other",
        projectId: "project-other",
        repoId: "project-other",
        name: "Other workspace",
        title: "Other workspace",
        summaryId: "workspace-other",
        sourceBranch: "main",
        branch: "feature-other",
      },
      {
        id: "folder-1",
        projectId: "local-folder",
        repoId: "folder-1",
        name: "Folder 1",
        title: "Folder 1",
        summaryId: "folder-1",
        sourceBranch: "",
        branch: "",
        kind: "folder",
      },
    ]);
    navigatorOrder.ids = ["workspace-other", "folder-1"];
    workspaceSelectionStore.setState({ activeWorkspaceId: "workspace-other", activeProjectId: "project-other" });

    followWorkspaceListChanges();
    const deletion = deleteLocalFolder("folder-1");
    await vi.waitFor(() => expect(rpcMocks.deleteLocalFolder).toHaveBeenCalledWith({ id: "folder-1" }));
    workspaceSelectionStore.setState({ activeWorkspaceId: "folder-1", activeProjectId: "local-folder" });
    resolveDaemonDelete?.();
    await deletion;
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "workspace-other",
      activeProjectId: "project-other",
    });
    expect(resolveTabForWorkspace).toHaveBeenLastCalledWith("workspace-other");
  });

  it("uses the current workspace order after deferred folder deletion while reconciling original tabs", async () => {
    let resolveDaemonDelete: (() => void) | undefined;
    rpcMocks.deleteLocalFolder.mockReturnValueOnce(
      new Promise<undefined>((resolve) => {
        resolveDaemonDelete = () => resolve(undefined);
      }),
    );
    const resolveTabForWorkspace = vi.fn();
    const removeWorkspaceTaskCounts = vi.fn();
    tabStore.setState({ resolveTabForWorkspace });
    chatStore.setState({ removeWorkspaceTaskCounts });
    seedWorkspaces([
      {
        id: "workspace-a",
        projectId: "project-a",
        repoId: "project-a",
        name: "Workspace A",
        title: "Workspace A",
        summaryId: "workspace-a",
        sourceBranch: "main",
        branch: "feature-a",
      },
      {
        id: "folder-1",
        projectId: "local-folder",
        repoId: "folder-1",
        name: "Folder 1",
        title: "Folder 1",
        summaryId: "folder-1",
        sourceBranch: "",
        branch: "",
        kind: "folder",
      },
      {
        id: "workspace-b",
        projectId: "project-b",
        repoId: "project-b",
        name: "Workspace B",
        title: "Workspace B",
        summaryId: "workspace-b",
        sourceBranch: "main",
        branch: "feature-b",
      },
    ]);
    navigatorOrder.ids = ["workspace-a", "folder-1", "workspace-b"];
    workspaceSelectionStore.setState({ activeWorkspaceId: "folder-1", activeProjectId: "local-folder" });

    followWorkspaceListChanges();
    const deletion = deleteLocalFolder("folder-1");
    await vi.waitFor(() => expect(rpcMocks.deleteLocalFolder).toHaveBeenCalledWith({ id: "folder-1" }));
    removeWorkspace("workspace-a");
    resolveDaemonDelete?.();
    await deletion;
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "workspace-b",
      activeProjectId: "project-b",
    });
    expect(resolveTabForWorkspace).toHaveBeenLastCalledWith("workspace-b");
    // Each removal cleans up after itself.
    expect(removeWorkspaceTaskCounts).toHaveBeenCalledWith(["workspace-a"]);
    expect(removeWorkspaceTaskCounts).toHaveBeenCalledWith(["folder-1"]);
  });
});
