// @vitest-environment jsdom

import { buildWorkspace } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TitleBar } from "./TitleBar";

const remoteProject: ProjectWithWorkspaces = {
  id: "repo-1",
  name: "Repo 1",
  sourceType: "git",
  repoKey: "repo-1",
  icon: "folder",
  color: "#111111",
  workspaces: [],
} as unknown as ProjectWithWorkspaces;

const folderWorkspace = buildWorkspace({
  id: "folder-1",
  projectId: "notes",
  nodeId: "node-1",
  name: "Notes",
  localPath: "/tmp/notes",
  kind: "primary",
  status: "active",
  nonGit: true,
});

const folderProject = {
  id: "notes",
  name: "Notes",
  sourceType: "folder",
  icon: "book",
  color: "#222222",
  workspaces: [folderWorkspace],
} as unknown as ProjectWithWorkspaces;

const mocked = vi.hoisted(() => {
  const stateRef: {
    current: {
      projects: ProjectWithWorkspaces[];
      workspaces: WorkspaceRecord[];
      selectedProjectId: string;
      selectedWorkspaceId: string;
      displayProjectIds: string[];
    };
  } = {
    current: { projects: [], workspaces: [], selectedProjectId: "", selectedWorkspaceId: "", displayProjectIds: [] },
  };
  return { stateRef, activateProject: vi.fn() };
});

vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({
    window: {
      isFullscreen: () => Promise.resolve(false),
    },
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useInRouterContext: () => true,
}));

vi.mock("./DaemonVersionWarning", () => ({
  DaemonVersionWarning: () => null,
}));

vi.mock("../../../../domains/subscription-usage/features/usage-monitor/UsageMonitor", () => ({
  UsageMonitor: () => null,
}));
vi.mock("../../../../domains/terminal/features/ports/PortsControl", () => ({
  PortsControl: () => null,
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../../../../domains/session/state/sessionStore", () => ({
  sessionStore: (selector: (state: { daemonVersion?: string; appVersion?: string }) => unknown) =>
    selector({ daemonVersion: "1.0.0", appVersion: "1.0.0" }),
}));

vi.mock("../../../../domains/workspace/queries/workspaceLookups", async () =>
  (await import("../../../../domains/workspace/queries/lookupsMock.testUtils")).createWorkspaceLookupsMock(
    () => mocked.stateRef.current.workspaces as never,
  ),
);
vi.mock("@renderer/domains/workspace/state/workspaceStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/workspace/state/workspaceStore")>()),
  workspaceStore: Object.assign(
    (selector: (state: Record<string, unknown>) => unknown) =>
      selector({
        agentStatusByWorkspaceId: {},
        unreadToneByWorkspaceId: {},
        activeProjectId: mocked.stateRef.current.selectedProjectId,
        activeWorkspaceId: mocked.stateRef.current.selectedWorkspaceId,
      }),
    { getState: () => ({ activateProject: mocked.activateProject }) },
  ),
}));

vi.mock("../../../../domains/workspace/queries/projectLookups", async () =>
  (await import("../../../../domains/workspace/queries/lookupsMock.testUtils")).createProjectLookupsMock(
    () => mocked.stateRef.current.projects as never,
    () => mocked.stateRef.current.displayProjectIds,
  ),
);

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => "darwin",
}));

vi.mock("@renderer/ui/project/projectIcons", () => ({
  renderProjectIcon: (iconId: string | undefined, size: number) => {
    const { LuFolder } = require("react-icons/lu") as typeof import("react-icons/lu");
    return <LuFolder size={size} data-testid={iconId ? `project-icon-${iconId}` : "project-icon-default"} />;
  },
}));
afterEach(() => {
  cleanup();
});

beforeEach(() => {
  mocked.stateRef.current = {
    projects: [remoteProject, folderProject],
    workspaces: [folderWorkspace],
    selectedProjectId: "notes",
    selectedWorkspaceId: "folder-1",
    displayProjectIds: ["repo-1", "notes"],
  };
});

describe("TitleBar", () => {
  it("shows a folder project without a workspace selector or commands", () => {
    render(<TitleBar />);

    expect(screen.getByText("Notes")).toBeTruthy();
    expect(screen.queryByTestId("main-pane-workspace-selector")).toBeNull();
    expect(screen.queryByRole("button", { name: "project.commands.runAria" })).toBeNull();
  });

  it("renders a project name and the workspace selector when a git project is selected", () => {
    mocked.stateRef.current.selectedProjectId = "repo-1";
    mocked.stateRef.current.selectedWorkspaceId = "";
    render(<TitleBar />);
    expect(screen.getByText("Repo 1")).toBeTruthy();
    expect(screen.queryByText("project.unknown")).toBeNull();
    expect(screen.getByTestId("main-pane-workspace-selector")).toBeTruthy();
  });
});

describe("ProjectSelector", () => {
  it("lists folder projects with the other projects and opens their workspace", () => {
    mocked.stateRef.current.selectedProjectId = "repo-1";
    mocked.stateRef.current.selectedWorkspaceId = "";
    render(<TitleBar />);
    fireEvent.click(screen.getByRole("button", { name: "project.selected" }));

    expect(screen.getByRole("menuitem", { name: "Repo 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Notes" }));

    expect(mocked.activateProject).toHaveBeenCalledWith({ projectId: "notes", workspaceId: "folder-1" });
  });
});
