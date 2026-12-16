// @vitest-environment jsdom

import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { type Mock, vi } from "vitest";

type MockedCommands = {
  openNewWorkspace: ReturnType<typeof vi.fn>;
  createWorkspace: ReturnType<typeof vi.fn>;
  renameWorkspace: ReturnType<typeof vi.fn>;
  renameWorkspaceBranch: ReturnType<typeof vi.fn>;
  getGitAuthorName: Mock<(params: unknown) => unknown>;
  listGitBranches: Mock<(params: unknown) => unknown>;
  listAgentModels: Mock<(params: unknown) => unknown>;
  listCliStatuses: Mock<(params: unknown) => unknown>;
  listClaudeModels: Mock<(params: unknown) => unknown>;
};

// biome-ignore lint/suspicious/noVar: var hoisting is required for vi.mock factory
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
    listCliStatuses: vi.fn(),
    listClaudeModels: vi.fn(),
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

vi.mock("./openNewWorkspace", () => ({
  get openNewWorkspace() {
    return getMockedCommands().openNewWorkspace;
  },
}));

vi.mock("../../mutations/workspaceMutations", () => ({
  get createWorkspace() {
    return getMockedCommands().createWorkspace;
  },
  get renameWorkspace() {
    return getMockedCommands().renameWorkspace;
  },
  get renameWorkspaceBranch() {
    return getMockedCommands().renameWorkspaceBranch;
  },
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.listModels": () => getMockedCommands().listAgentModels(undefined),
    "git.branches": (params) => getMockedCommands().listGitBranches(params),
    "git.authorName": (params) => getMockedCommands().getGitAuthorName(params),
    "cliTools.listStatuses": (params) => getMockedCommands().listCliStatuses(params),
    "agent.listModels": (params) => getMockedCommands().listClaudeModels(params),
  })),
);
