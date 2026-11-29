// @vitest-environment jsdom

import { agentSettingsStore } from "@renderer/domains/agent/state/agentSettingsStore";
import { getProjects } from "@renderer/domains/project";
import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { sessionStore } from "@renderer/domains/session";
import { workspaceSettingsStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectStore } from "../../../../domains/project/state/projectStore";
import { workspaceStore } from "../../../../domains/workspace/state/workspaceStore";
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

vi.mock("@renderer/domains/agent", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/agent")>();
  return {
    ...actual,
    get listAgentModels() {
      return listAgentModels;
    },
  };
});

vi.mock("../../../domains/workbench", () => ({
  useDialogRegistration: () => {},
}));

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

const initialWorkspaceStoreState = workspaceStore.getState();
const initialAgentSettingsStoreState = agentSettingsStore.getState();
const initialWorkspaceSettingsStoreState = workspaceSettingsStore.getState();
const initialSessionStoreState = sessionStore.getState();

describe("CreateWorkspaceDialogView node payload", () => {
  beforeEach(() => {
    workspaceStore.setState(initialWorkspaceStoreState, true);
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
    workspaceStore.setState(initialWorkspaceStoreState, true);
    agentSettingsStore.setState(initialAgentSettingsStoreState, true);
    workspaceSettingsStore.setState(initialWorkspaceSettingsStoreState, true);
    sessionStore.setState(initialSessionStoreState, true);
    cleanup();
    vi.clearAllMocks();
  });

  it("creates the workspace on the current daemon node", async () => {
    render(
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
