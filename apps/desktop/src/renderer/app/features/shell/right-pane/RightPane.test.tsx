// @vitest-environment jsdom

import { layoutStore } from "@renderer/app/state/layoutStore";
import { quickOpenStore } from "@renderer/domains/files";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RightPane } from "./RightPane";

const openTab = vi.fn();
const closeTab = vi.fn();
const changesMountTracker = vi.fn();
const changesUnmountTracker = vi.fn();
const layoutStoreState: { current: Record<string, unknown> } = {
  current: {
    rightPaneTabByWorkspaceId: {},
    isRightPaneHiddenByWorkspaceId: {},
    setRightPaneTab: (workspaceId: string, tab: string) => {
      layoutStoreState.current.rightPaneTabByWorkspaceId = {
        ...(layoutStoreState.current.rightPaneTabByWorkspaceId as Record<string, string>),
        [workspaceId]: tab,
      };
    },
    setRightPaneHidden: (workspaceId: string, hidden: boolean) => {
      layoutStoreState.current.isRightPaneHiddenByWorkspaceId = {
        ...(layoutStoreState.current.isRightPaneHiddenByWorkspaceId as Record<string, boolean>),
        [workspaceId]: hidden,
      };
    },
  },
};

const navStoreState: { current: { activeProjectId: string; activeWorkspaceId: string } } = {
  current: { activeProjectId: "project-1", activeWorkspaceId: "workspace-1" },
};

const workspaceStoreState: { current: Record<string, unknown> } = {
  current: {
    workspaces: [{ id: "workspace-1", localPath: "/tmp/repo" }],
    projects: [],
    gitChangesCountByWorkspaceId: {},
    tabs: [
      {
        id: "tab-file-a",
        workspaceId: "workspace-1",
        title: "a.ts",
        pinned: false,
        kind: "file",
        data: {
          path: "a.ts",
          content: "",
          savedContent: "",
          isDirty: false,
          isTemporary: false,
        },
      },
    ],
    openTab: (...args: unknown[]) => openTab(...args),
    closeTab: (...args: unknown[]) => closeTab(...args),
  },
};

vi.mock("../../../../domains/local-task/features/workspace-tasks/WorkspaceTasksView", () => ({
  WorkspaceTasksView: ({ workspaceId }: { workspaceId: string }) => (
    <div data-testid="workspace-tasks-view">{workspaceId}</div>
  ),
}));

vi.mock("../../../../domains/files/features/file-manager/FileManagerView", () => ({
  FileManagerView: () => <div data-testid="mock-file-manager" />,
}));

function TrackedChangesTabView() {
  useEffect(() => {
    changesMountTracker();
    return () => {
      changesUnmountTracker();
    };
  }, []);

  return <div data-testid="mock-changes-tab" />;
}

vi.mock("../../../../domains/git/features/change-kinds/useChangeKinds", () => ({ useChangeKinds: () => ({}) }));

vi.mock("../../../../domains/git/features/changes-tab/ChangesTabView", () => ({
  ChangesTabView: TrackedChangesTabView,
}));

vi.mock("../../../../domains/git/features/pull-request-tab/PullRequestTabView", () => ({
  PullRequestTabView: () => <div data-testid="mock-pr-tab" />,
}));

vi.mock("../../../../domains/workspace/queries/workspaceLookups", async () =>
  (await import("../../../../domains/workspace/queries/lookupsMock.testUtils")).createWorkspaceLookupsMock(
    () => workspaceStoreState.current.workspaces as never,
  ),
);
vi.mock("../../../../domains/workspace/queries/projectLookups", async () =>
  (await import("../../../../domains/workspace/queries/lookupsMock.testUtils")).createProjectLookupsMock(
    () => workspaceStoreState.current.projects as never,
  ),
);
vi.mock("@renderer/domains/workspace/state/workspaceStore", () => ({
  workspaceStore: Object.assign(
    vi.fn((selector: (state: { activeProjectId: string; activeWorkspaceId: string }) => unknown) =>
      selector(navStoreState.current),
    ),
    { getState: () => navStoreState.current },
  ),
}));

vi.mock("../../../state/layoutStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../state/layoutStore")>()),
  layoutStore: Object.assign(
    (selector: (state: Record<string, unknown>) => unknown) => selector(layoutStoreState.current),
    {
      getState: () => layoutStoreState.current,
      setState: (partial: Record<string, unknown>) => Object.assign(layoutStoreState.current, partial),
    },
  ),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, params?: { path?: string; count?: number }) => {
      const translations: Record<string, string> = {
        "files.files": "Files",
        "files.changes": `Changes ${params?.count ?? 0}`,
        "workspace.pr.tab": "PR",
        "files.actions.createFile": "Create File",
        "files.actions.createFolder": "Create Folder",
        "files.actions.rename": "Rename",
        "files.actions.delete": "Delete",
        "files.actions.copy": "Copy",
        "files.actions.cut": "Cut",
        "files.actions.paste": "Paste",
        "files.actions.copyPath": "Copy Path",
        "files.actions.copyRelativePath": "Copy Relative Path",
        "files.actions.openInFinder": "Open in Finder",
        "files.actions.openInExplorer": "Open in Explorer",
        "files.actions.openInExternalApp": "Open in...",
        "files.actions.refresh": "Refresh",
        "files.createFile.prompt": "New file name",
        "files.createFolder.prompt": "New folder name",
        "files.delete.confirmFile": `Delete file '${params?.path ?? ""}'?`,
        "files.delete.confirmDirectory": `Delete folder '${params?.path ?? ""}' and all contents?`,
        "files.git.unstaged": "Unstaged",
        "files.git.staged": "Staged",
        "files.git.untracked": "Untracked",
        "files.operations.failed": "File operation failed.",
        "files.operations.modes.copy": "Copying",
        "files.operations.modes.move": "Moving",
        "files.operations.modes.import": "Importing",
        "files.operations.progress": "Progress",
        "files.operations.progressWithPath": "Progress Path",
        "files.search.title": "Search files",
        "files.search.placeholder": "Search files...",
        "files.search.empty": "No matching files.",
        "terminal.title": "Terminal",
        "common.actions.cancel": "Cancel",
      };

      return translations[key] ?? key;
    },
  }),
}));

describe("RightPane", () => {
  beforeEach(() => {
    openTab.mockReset();
    closeTab.mockReset();
    changesMountTracker.mockReset();
    changesUnmountTracker.mockReset();
    layoutStore.setState({
      rightPaneTabByWorkspaceId: { "workspace-1": "files" },
      isRightPaneHiddenByWorkspaceId: {},
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the right pane container", () => {
    render(<RightPane />);

    expect(screen.getByTestId("dashboard-sidebar")).toBeTruthy();
  });

  it("renders PR content when PR pane is active", async () => {
    render(<RightPane />);

    layoutStore.getState().setRightPaneTab("workspace-1", "pr");
    expect(await screen.findByTestId("mock-pr-tab")).toBeTruthy();
  });

  it("activates the PR pane from store state", async () => {
    render(<RightPane />);

    layoutStore.getState().setRightPaneTab("workspace-1", "pr");
    expect(screen.getByTestId("mock-pr-tab")).toBeTruthy();
  });

  it("opens quick-open search when requested without switching tabs", async () => {
    render(<RightPane />);

    layoutStore.getState().setRightPaneTab("workspace-1", "changes");
    expect(await screen.findByTestId("mock-changes-tab")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Search files..." })).toBeNull();

    quickOpenStore.getState().open();

    expect(screen.queryByRole("textbox", { name: "Search files..." })).toBeNull();
    expect(screen.getByTestId("mock-changes-tab")).toBeTruthy();
  });

  it("activates files pane from store state", async () => {
    render(<RightPane />);

    layoutStore.getState().setRightPaneTab("workspace-1", "changes");
    expect(await screen.findByTestId("mock-changes-tab")).toBeTruthy();

    layoutStore.getState().setRightPaneTab("workspace-1", "files");
    await waitFor(() => {
      expect(layoutStore.getState().rightPaneTabByWorkspaceId["workspace-1"]).toBe("files");
    });
  });

  it("activates changes pane from store state", async () => {
    render(<RightPane />);

    layoutStore.getState().setRightPaneTab("workspace-1", "changes");
    expect(await screen.findByTestId("mock-changes-tab")).toBeTruthy();
  });

  it("falls back to the files pane for a folder project", async () => {
    const previousProjects = workspaceStoreState.current.projects;
    const previousWorkspaces = workspaceStoreState.current.workspaces;
    const notesPrimary = {
      id: "workspace-1",
      projectId: "notes",
      name: "Notes",
      localPath: "/tmp/notes",
      kind: "primary",
    };
    workspaceStoreState.current.projects = [
      { id: "notes", name: "Notes", sourceType: "folder", workspaces: [notesPrimary] },
    ];
    workspaceStoreState.current.workspaces = [notesPrimary];

    render(<RightPane />);

    layoutStore.getState().setRightPaneTab("workspace-1", "changes");
    const fileManager = screen.getByTestId("mock-file-manager");
    expect(fileManager.parentElement && window.getComputedStyle(fileManager.parentElement).visibility).toBe("visible");
    const changesTab = screen.getByTestId("mock-changes-tab");
    expect(changesTab.parentElement && window.getComputedStyle(changesTab.parentElement).visibility).toBe("hidden");

    workspaceStoreState.current.projects = previousProjects;
    workspaceStoreState.current.workspaces = previousWorkspaces;
  });

  it("registers the workspace Tasks content in the right pane", () => {
    layoutStoreState.current.rightPaneTabByWorkspaceId = { "workspace-1": "tasks" };
    render(<RightPane />);
    expect(screen.getByTestId("workspace-tasks-view").textContent).toBe("workspace-1");
  });
});
