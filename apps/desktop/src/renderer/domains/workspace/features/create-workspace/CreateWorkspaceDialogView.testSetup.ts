// @vitest-environment jsdom

import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { type Mock, vi } from "vitest";
import { workspaceSettingsStore } from "../../state/workspaceSettingsStore";

type MockedCommands = {
  openNewWorkspace: ReturnType<typeof vi.fn>;
  createWorkspace: ReturnType<typeof vi.fn>;
  renameWorkspace: ReturnType<typeof vi.fn>;
  renameWorkspaceBranch: ReturnType<typeof vi.fn>;
  getGitAuthorName: Mock<(params: unknown) => unknown>;
  listGitBranches: Mock<(params: unknown) => unknown>;
  listAgentModels: Mock<(params: unknown) => unknown>;
};

// biome-ignore lint/style/noVar: var hoisting is required for vi.mock factory
var mocked: MockedCommands | undefined;

export function getMockedCommands(): MockedCommands {
  if (mocked) {
    return mocked;
  }

  mocked = {
    openNewWorkspace: vi.fn(),
    createWorkspace: vi.fn(),
    renameWorkspace: vi.fn(),
    renameWorkspaceBranch: vi.fn(),
    getGitAuthorName: vi.fn(),
    listGitBranches: vi.fn(),
    listAgentModels: vi.fn(),
  };

  return mocked;
}

export function resetMockedCommands() {
  mocked = undefined;
}

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, i) => ({
        index: i,
        key: `virtual-${i}`,
        start: i * 36,
        size: 36,
      })),
    getTotalSize: () => count * 36,
    scrollToIndex: () => {},
    measureElement: () => {},
  }),
}));

vi.mock("../../commands/openNewWorkspace", () => ({
  get openNewWorkspace() {
    return getMockedCommands().openNewWorkspace;
  },
}));

vi.mock("../../commands/workspaceCreateCommand", () => ({
  get createWorkspace() {
    return getMockedCommands().createWorkspace;
  },
}));

vi.mock("../../commands/workspaceCommands", () => ({
  get renameWorkspace() {
    return getMockedCommands().renameWorkspace;
  },
  get renameWorkspaceBranch() {
    return getMockedCommands().renameWorkspaceBranch;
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
      return getMockedCommands().createWorkspace;
    },
    get renameWorkspace() {
      return getMockedCommands().renameWorkspace;
    },
    get renameWorkspaceBranch() {
      return getMockedCommands().renameWorkspaceBranch;
    },
  };
});

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agent.listModels": (params) => getMockedCommands().listAgentModels(params),
    "git.branches": (params) => getMockedCommands().listGitBranches(params),
    "git.authorName": (params) => getMockedCommands().getGitAuthorName(params),
  })),
);
