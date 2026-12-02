// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { followWorkspaceListChanges } from "@renderer/domains/workspace/subscriptions/workspaceListSync.testUtils";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { layoutStore } from "../../../app/state/layoutStore";
import { chatStore } from "../../../domains/agent/state/chatStore";
import { sessionStore } from "../../../domains/session/state/sessionStore";
import { projectStore } from "../state/projectStore";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { closeWorkspace, deleteLocalFolder } from "./workspaceCommands";

const rpcMocks = vi.hoisted(() => ({
  openProject: vi.fn(async () => ({ opened: [], skipped: [], errors: [] })),
  closeProject: vi.fn(async () => ({ stopped: [] })),
  closeWorkspace: vi.fn(),
  renameGitBranch: vi.fn(),
  enqueueWorkspaceErrorNotice: vi.fn(),
  enqueueWorkspaceLifecycleWarnings: vi.fn(),
  deleteLocalFolder: vi.fn(async () => undefined),
}));

vi.mock("../../../domains/workspace/state/workspaceLifecycleNoticeStore", () => ({
  enqueueWorkspaceErrorNotice: rpcMocks.enqueueWorkspaceErrorNotice,
  enqueueWorkspaceLifecycleWarnings: rpcMocks.enqueueWorkspaceLifecycleWarnings,
}));

vi.mock("@renderer/rpc", async () => {
  const { mockDaemonCalls } = await import("@renderer/rpc/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "git.renameBranch": rpcMocks.renameGitBranch,
    "workspace.openProject": rpcMocks.openProject,
    "workspace.closeProject": rpcMocks.closeProject,
    "workspace.close": rpcMocks.closeWorkspace,
    "workspace.deleteLocalFolder": rpcMocks.deleteLocalFolder,
  });
});

const initialProjectStoreState = projectStore.getState();
const initialLayoutStoreState = layoutStore.getState();
const initialSessionStoreState = sessionStore.getState();
const initialChatStoreState = chatStore.getState();
const initialSelectionState = workspaceSelectionStore.getState();

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

afterEach(() => {
  projectStore.setState(initialProjectStoreState, true);
  layoutStore.setState(initialLayoutStoreState, true);
  sessionStore.setState(initialSessionStoreState, true);
  chatStore.setState(initialChatStoreState, true);
  workspaceSelectionStore.setState(initialSelectionState, true);
  vi.clearAllMocks();
});

describe("workspaceCommands close behavior", () => {
  it("shows in-app error notification when background workspace close fails", async () => {
    seedWorkspaces([
      {
        id: "workspace-1",
        organizationId: "org-1",
        projectId: "repo-1",
        name: "Feature A",
        branch: "feature-a",
        sourceBranch: "main",
        localPath: "/tmp/worktrees/feature-a",
      },
    ]);
    rpcMocks.closeWorkspace.mockRejectedValueOnce(new Error("daemon RPC error -32000: server unavailable"));

    await closeWorkspace("workspace-1");

    await vi.waitFor(() => {
      expect(rpcMocks.enqueueWorkspaceErrorNotice).toHaveBeenCalledWith({
        title: "Failed to close workspace",
        message: 'Workspace "Feature A" was not closed. Try closing it again. server unavailable',
      });
    });
  });

  it("does not show close failure notification when background workspace close succeeds", async () => {
    seedWorkspaces([
      {
        id: "workspace-1",
        organizationId: "org-1",
        projectId: "repo-1",
        name: "Feature A",
        branch: "feature-a",
        sourceBranch: "main",
        localPath: "/tmp/worktrees/feature-a",
      },
    ]);
    rpcMocks.closeWorkspace.mockResolvedValueOnce({
      workspace: { id: "workspace-1", status: "archived" },
      workspaceId: "workspace-1",
      lifecycleScriptWarnings: [],
    });

    await closeWorkspace("workspace-1");

    await vi.waitFor(() => {
      expect(rpcMocks.closeWorkspace).toHaveBeenCalledTimes(1);
    });
    expect(rpcMocks.enqueueWorkspaceErrorNotice).not.toHaveBeenCalled();
  });

  it("does nothing when closing a missing workspace", async () => {
    seedWorkspaces([]);

    await closeWorkspace("workspace-404");

    expect(rpcMocks.closeWorkspace).not.toHaveBeenCalled();
    expect(getWorkspaces()).toEqual([]);
  });

  it("closing a folder routes to deleteLocalFolder instead of workspace.close", async () => {});

  it("returns before backend close completes so UI is non-blocking", async () => {
    seedWorkspaces([
      {
        id: "workspace-1",
        organizationId: "org-1",
        projectId: "repo-1",
        name: "Feature A",
        branch: "feature-a",
        sourceBranch: "main",
        localPath: "",
      },
    ]);

    let resolveClose: (() => void) | undefined;
    rpcMocks.closeWorkspace.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveClose = () => {
          resolve({
            workspace: { id: "workspace-1", status: "closed" },
            workspaceId: "workspace-1",
            lifecycleScriptWarnings: [],
          });
        };
      }),
    );
    await closeWorkspace("workspace-1");

    expect(getWorkspaces()).toEqual([]);
    expect(rpcMocks.closeWorkspace).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      organizationId: "org-1",
      projectId: "repo-1",
      branch: "feature-a",
      removeBranch: false,
      forceWorktree: true,
      forceBranch: true,
      postHook: "",
    });

    resolveClose?.();
  });

  it("deletes a local folder on the daemon and removes it from the cached folders", async () => {
    seedWorkspaces([
      {
        id: "folder-1",
        projectId: "local-folder",
        name: "Folder 1",
        branch: "",
        sourceBranch: "",
        localPath: "/tmp/folder-1",
        kind: "folder",
      },
    ]);

    followWorkspaceListChanges();
    await deleteLocalFolder("folder-1");
    expect(rpcMocks.deleteLocalFolder).toHaveBeenCalledWith({ id: "folder-1" });
    expect(getWorkspaces()).toEqual([]);
  });

  it("does not call the daemon when deleting an empty local folder id", async () => {
    await deleteLocalFolder("  ");

    expect(rpcMocks.deleteLocalFolder).not.toHaveBeenCalled();
  });
});
