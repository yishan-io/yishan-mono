// @vitest-environment jsdom

import { agentSettingsStore } from "@renderer/domains/agent/state/agentSettingsStore";
import { sessionStore } from "@renderer/domains/session";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectStore } from "../../../../domains/workspace/state/projectStore";
import { getProjects } from "../../state/projectLookups";
import { workspaceSettingsStore } from "../../state/workspaceSettingsStore";
import { CreateWorkspaceDialogView } from "./CreateWorkspaceDialogView";

const createWorkspace = vi.fn();
const renameWorkspace = vi.fn();
const renameWorkspaceBranch = vi.fn();
const listGitBranches = vi.fn();
const listAgentModels = vi.fn();
const setIsCreatingWorkspace = vi.fn();
const resetDraftInputs = vi.fn();

vi.mock("../../commands/workspaceCommands", () => ({
  get createWorkspace() {
    return createWorkspace;
  },
  get renameWorkspace() {
    return renameWorkspace;
  },
  get renameWorkspaceBranch() {
    return renameWorkspaceBranch;
  },
}));

vi.mock("@renderer/domains/workspace", async () => {
  const { workspaceSettingsStore } = await import("../../state/workspaceSettingsStore");
  const { useWorkspaceBranchPrefixSettings } = await import("../../hooks/useWorkspaceBranchPrefixSettings");
  const { resolveGitBranchPrefix } = await import("../../naming/branchPrefix");
  return {
    workspaceSettingsStore,
    useWorkspaceBranchPrefixSettings,
    resolveGitBranchPrefix,
    get createWorkspace() {
      return createWorkspace;
    },
    get renameWorkspace() {
      return renameWorkspace;
    },
    get renameWorkspaceBranch() {
      return renameWorkspaceBranch;
    },
  };
});

vi.mock("@renderer/domains/git", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/git")>();
  return {
    ...actual,
    get listGitBranches() {
      return listGitBranches;
    },
  };
});

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => ({ "agent.listModels": listAgentModels }));
});

vi.mock("./useCreateWorkspaceDialogState", () => ({
  useCreateWorkspaceDialogState: () => ({
    selectedProjectId: "repo-1",
    setSelectedProjectId: vi.fn(),
    sourceBranchOptions: ["main"],
    sourceBranchGroups: {
      localBranches: ["main"],
      worktreeBranches: [],
      remoteBranches: [],
    },
    sourceBranch: "main",
    setSourceBranch: vi.fn(),
    sourceBranchMenuAnchorEl: null,
    setSourceBranchMenuAnchorEl: vi.fn(),
    isLoadingSourceBranches: false,
    name: "Node Workspace",
    setName: vi.fn(),
    targetBranch: "node-workspace",
    setTargetBranch: vi.fn(),
    hasEditedTargetBranchRef: { current: false },
    isCreatingWorkspace: false,
    setIsCreatingWorkspace,
    resetDraftInputs,
    selectedWorkspace: undefined,
    defaultBranchPrefix: "",
    taskAgentKind: "",
    setTaskAgentKind: vi.fn(),
    taskPrompt: "",
    setTaskPrompt: vi.fn(),
    taskModel: "",
    setTaskModel: vi.fn(),
  }),
}));

const initialAgentSettingsStoreState = agentSettingsStore.getState();
const initialWorkspaceSettingsStoreState = workspaceSettingsStore.getState();
const initialSessionStoreState = sessionStore.getState();

describe("CreateWorkspaceDialogView node payload", () => {
  beforeEach(() => {
    seedWorkspaces([]);
    seedProjects(getProjects(), { visibleProjectIds: ["repo-1"] });
    agentSettingsStore.setState(
      {
        ...initialAgentSettingsStoreState,
        inUseByAgentKind: {
          opencode: true,
          codex: true,
          claude: true,
          gemini: true,
          pi: true,
          copilot: true,
          cursor: true,
        },
      },
      true,
    );
    workspaceSettingsStore.setState(
      {
        ...initialWorkspaceSettingsStoreState,
        prefixMode: "none",
        customPrefix: "",
      },
      true,
    );
    sessionStore.setState({ daemonId: "daemon-1" });
    createWorkspace.mockResolvedValue(undefined);
    listAgentModels.mockResolvedValue({ models: [] });
  });

  afterEach(() => {
    agentSettingsStore.setState(initialAgentSettingsStoreState, true);
    workspaceSettingsStore.setState(initialWorkspaceSettingsStoreState, true);
    sessionStore.setState(initialSessionStoreState, true);
    cleanup();
    vi.clearAllMocks();
  });

  it("creates the workspace on the current daemon node", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/"]}>
        <CreateWorkspaceDialogView open projectId="repo-1" onClose={() => {}} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        name: "Node Workspace",
        sourceBranch: "main",
        targetBranch: "node-workspace",
        nodeId: "daemon-1",
        taskRun: undefined,
      });
    });
  });
});
