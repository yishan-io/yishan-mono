// @vitest-environment jsdom

import { agentSettingsStore } from "@renderer/domains/agent/state/agentSettingsStore";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import { sessionStore } from "../../../../domains/session/state/sessionStore";
import { workspacePreference } from "../../queries/workspacePreference";

import {
  buildWorkspace,
  seedProjects,
  seedWorkspaces,
} from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { getProjects } from "../../queries/projectLookups";
import { getMockedCommands, resetMockedCommands } from "./CreateWorkspaceDialog.testSetup";

export { getMockedCommands };

const defaultAgentSettingsState = {
  inUseByAgentKind: {
    opencode: true,
    codex: true,
    claude: true,
    gemini: true,
    pi: true,
    copilot: true,
    cursor: true,
  },
};

const initialSessionStoreState = sessionStore.getState();

function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={rendererQueryClient}>{children}</QueryClientProvider>;
}

export function renderDialog(ui: ReactElement) {
  const result = render(<MemoryRouter initialEntries={["/"]}>{ui}</MemoryRouter>, { wrapper: Providers });

  return {
    ...result,
    rerender: (nextUi: ReactElement) => {
      result.rerender(<MemoryRouter initialEntries={["/"]}>{nextUi}</MemoryRouter>);
    },
  };
}

/** The daemon's answer for a repository with only local branches. */
export function branchList(localBranches: string[]) {
  return { currentBranch: "", branches: localBranches, localBranches };
}

export function renameTarget() {
  return buildWorkspace({
    id: "workspace-1",
    projectId: "repo-1",
    name: "Workspace One",
    sourceBranch: "main",
    branch: "feature/original",
    localPath: "/tmp/worktrees/workspace-1",
  });
}

export function setupCreateWorkspaceDialogViewTests() {
  beforeEach(() => {
    seedProjects(getProjects(), { visibleProjectIds: ["repo-1", "repo-2"] });
    seedProjects([
      {
        id: "repo-1",
        name: "Repo One",
        localPath: "/tmp/repo-1",
        repoKey: "repo-1",
        defaultBranch: "main",
      },
      {
        id: "repo-2",
        name: "Repo Two",
        localPath: "/tmp/repo-2",
        defaultBranch: "develop",
      },
    ]);

    seedWorkspaces([
      {
        id: "workspace-repo-1",
        kind: "primary",
        projectId: "repo-1",
        name: "Repo One",
        branch: "main",
        localPath: "/tmp/repo-1",
      },
      {
        id: "workspace-repo-2",
        kind: "primary",
        projectId: "repo-2",
        name: "Repo Two",
        branch: "develop",
        localPath: "/tmp/repo-2",
      },
    ]);

    getMockedCommands().listGitBranches.mockImplementation(async (params) => {
      if ((params as { workspaceId: string }).workspaceId === "workspace-repo-2") {
        return branchList(["master", "develop", "release/1.0"]);
      }

      return branchList(["main", "feature/alpha"]);
    });
    getMockedCommands().getGitAuthorName.mockResolvedValue("Alice Chen");
    getMockedCommands().renameWorkspace.mockResolvedValue(undefined);
    getMockedCommands().renameWorkspaceBranch.mockResolvedValue(undefined);
    getMockedCommands().listAgentModels.mockResolvedValue({ models: [] });
    agentSettingsStore.setState(defaultAgentSettingsState);
    seedPreference(workspacePreference, {
      prefixMode: "none",
      customPrefix: "",
    });
    sessionStore.setState(initialSessionStoreState, true);
  });

  afterEach(() => {
    sessionStore.setState(initialSessionStoreState, true);
    agentSettingsStore.setState(defaultAgentSettingsState);
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
    resetMockedCommands();
  });
}
