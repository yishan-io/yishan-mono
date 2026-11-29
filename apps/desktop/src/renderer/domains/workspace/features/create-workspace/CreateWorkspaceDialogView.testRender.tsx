// @vitest-environment jsdom

import { agentSettingsStore } from "@renderer/domains/agent/state/agentSettingsStore";
import { workspaceSettingsStore } from "@renderer/domains/workspace";
import { cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import { projectStore } from "../../../../domains/project/state/projectStore";
import { sessionStore } from "../../../../domains/session/state/sessionStore";
import { workspaceStore } from "../../../../domains/workspace/state/workspaceStore";

import { getProjects } from "@renderer/domains/project";
import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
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

const initialWorkspaceStoreState = workspaceStore.getState();
const initialProjectStoreState = projectStore.getState();
const initialWorkspaceSettingsStoreState = workspaceSettingsStore.getState();
const initialSessionStoreState = sessionStore.getState();

export function renderDialog(ui: ReactElement) {
  const result = render(<MemoryRouter initialEntries={["/"]}>{ui}</MemoryRouter>);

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
  );
}

export function seedRenameWorkspace() {
  seedWorkspaces([
    {
      id: "workspace-1",
      repoId: "repo-1",
      name: "Workspace One",
      title: "Workspace One",
      sourceBranch: "main",
      branch: "feature/original",
      summaryId: "workspace-1",
      worktreePath: "/tmp/worktrees/workspace-1",
    },
  ]);
}

export function setupCreateWorkspaceDialogViewTests() {
  beforeEach(() => {
    workspaceStore.setState(
      {
        ...initialWorkspaceStoreState,
      },
      true,
    );
    seedProjects(getProjects(), { visibleProjectIds: ["repo-1", "repo-2"] });
    seedProjects([
      {
        id: "repo-1",
        key: "repo-1",
        name: "Repo One",
        path: "/tmp/repo-1",
        localPath: "/tmp/repo-1",
        worktreePath: "/tmp/worktrees-1",
        defaultBranch: "main",
        missing: false,
      },
      {
        id: "repo-2",
        key: "repo-2",
        name: "Repo Two",
        path: "/tmp/repo-2",
        localPath: "/tmp/repo-2",
        worktreePath: "/tmp/worktrees-2",
        defaultBranch: "develop",
        missing: false,
      },
    ]);

    getMockedCommands().listGitBranches.mockImplementation(
      async ({ workspaceWorktreePath }: { workspaceWorktreePath: string }): Promise<{ branches: string[] }> => {
        if (workspaceWorktreePath === "/tmp/repo-2") {
          return { branches: ["master", "develop", "release/1.0"] };
        }

        return { branches: ["main", "feature/alpha"] };
      },
    );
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
    workspaceStore.setState(initialWorkspaceStoreState, true);
    workspaceSettingsStore.setState(initialWorkspaceSettingsStoreState, true);
    sessionStore.setState(initialSessionStoreState, true);
    agentSettingsStore.setState(defaultAgentSettingsState);
    cleanup();
    vi.clearAllMocks();
    resetMockedCommands();
  });
}
