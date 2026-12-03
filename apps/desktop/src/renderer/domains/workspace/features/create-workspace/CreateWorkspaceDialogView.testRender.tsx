// @vitest-environment jsdom

import { agentSettingsStore } from "@renderer/domains/agent/state/agentSettingsStore";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import { sessionStore } from "../../../../domains/session/state/sessionStore";
import { projectStore } from "../../../../domains/workspace/state/projectStore";
import { workspaceSettingsStore } from "../../state/workspaceSettingsStore";

import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { getProjects } from "../../state/projectLookups";
import { getMockedCommands, resetMockedCommands } from "./CreateWorkspaceDialogView.testSetup";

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

const initialProjectStoreState = projectStore.getState();
const initialWorkspaceSettingsStoreState = workspaceSettingsStore.getState();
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

function CurrentLocationView() {
  const location = useLocation();
  return <div data-testid="current-location">{`${location.pathname}${location.search}`}</div>;
}

export function renderDialogWithLocation(ui: ReactElement) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route
          path="/"
          element={
            <>
              {ui}
              <CurrentLocationView />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
    { wrapper: Providers },
  );
}

export function seedRenameWorkspace() {
  seedWorkspaces([
    {
      id: "workspace-1",
      projectId: "repo-1",
      name: "Workspace One",
      sourceBranch: "main",
      branch: "feature/original",
      localPath: "/tmp/worktrees/workspace-1",
    },
  ]);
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
      { id: "workspace-repo-1", projectId: "repo-1", name: "Repo One", branch: "main", localPath: "/tmp/repo-1" },
      { id: "workspace-repo-2", projectId: "repo-2", name: "Repo Two", branch: "develop", localPath: "/tmp/repo-2" },
    ]);

    getMockedCommands().listGitBranches.mockImplementation(async (params): Promise<{ branches: string[] }> => {
      if ((params as { workspaceId: string }).workspaceId === "workspace-repo-2") {
        return { branches: ["master", "develop", "release/1.0"] };
      }

      return { branches: ["main", "feature/alpha"] };
    });
    getMockedCommands().getGitAuthorName.mockResolvedValue("Alice Chen");
    getMockedCommands().renameWorkspace.mockResolvedValue(undefined);
    getMockedCommands().renameWorkspaceBranch.mockResolvedValue(undefined);
    getMockedCommands().listAgentModels.mockResolvedValue({ models: [] });
    agentSettingsStore.setState(defaultAgentSettingsState);
    workspaceSettingsStore.setState(
      {
        ...initialWorkspaceSettingsStoreState,
        prefixMode: "none",
        customPrefix: "",
      },
      true,
    );
    sessionStore.setState(initialSessionStoreState, true);
  });

  afterEach(() => {
    projectStore.setState(initialProjectStoreState, true);
    workspaceSettingsStore.setState(initialWorkspaceSettingsStoreState, true);
    sessionStore.setState(initialSessionStoreState, true);
    agentSettingsStore.setState(defaultAgentSettingsState);
    cleanup();
    vi.clearAllMocks();
    resetMockedCommands();
  });
}
