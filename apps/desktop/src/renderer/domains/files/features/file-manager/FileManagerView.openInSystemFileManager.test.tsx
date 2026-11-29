// @vitest-environment jsdom

import { fileTreeStore } from "@renderer/domains/files/state/fileTreeStore";
import { projectStore } from "@renderer/domains/project/state/projectStore";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileManagerView } from "./FileManagerView";

type TestFileTreeContextMenuRequest = {
  mouseX: number;
  mouseY: number;
  basePath: string;
  targetPath: string;
  targetIsDirectory: boolean;
  startCreateFile: () => void;
  startCreateFolder: () => void;
  startRename?: () => void;
};

type ListFilesBatchInput = {
  workspaceId: string;
  requests: Array<{ relativePath?: string; recursive?: boolean }>;
};

const mocks = vi.hoisted(() => {
  const listFiles = vi.fn();
  const lastLoadedFilesRef: {
    current: Array<{ path: string; isIgnored: boolean }>;
  } = { current: [] };
  const listFilesBatch = vi.fn(async (input: ListFilesBatchInput) => {
    const results = await Promise.all(
      input.requests.map(async (request) => {
        const response = await listFiles({
          workspaceId: input.workspaceId,
          relativePath: request.relativePath,
          recursive: request.recursive,
        });
        if (!request.relativePath && request.recursive) {
          lastLoadedFilesRef.current = response.files as Array<{
            path: string;
            isIgnored: boolean;
          }>;
        }
        return {
          request,
          files: response.files,
        };
      }),
    );

    return {
      results,
    };
  });
  // Simulates daemon search by filtering the cached file list for the query.
  const searchFiles = vi.fn(async (input: { workspaceId: string; query: string }) => {
    const query = input.query.toLowerCase();
    const matched = lastLoadedFilesRef.current
      .filter((f) => !f.isIgnored && f.path.toLowerCase().includes(query))
      .map((f) => {
        const pathLower = f.path.toLowerCase();
        const highlightedPathIndexes: number[] = [];
        let searchFrom = 0;
        for (let qi = 0; qi < query.length; qi++) {
          const queryCharacter = query[qi];
          if (!queryCharacter) {
            continue;
          }
          const idx = pathLower.indexOf(queryCharacter, searchFrom);
          if (idx !== -1) {
            highlightedPathIndexes.push(idx);
            searchFrom = idx + 1;
          }
        }
        return { path: f.path, score: 1, highlightedPathIndexes };
      });
    return matched;
  });
  const readFile = vi.fn();
  const createFile = vi.fn();
  const createFolder = vi.fn();
  const renameEntry = vi.fn();
  const deleteEntry = vi.fn();
  const openEntryInExternalApp = vi.fn();
  const listDetectedExternalAppIds = vi.fn();
  const readExternalClipboardSourcePaths = vi.fn();
  const copyFiles = vi.fn();
  const writeFileBase64 = vi.fn();
  const listGitChanges = vi.fn();
  const subscribeWorkspaceGitChanged = vi.fn<(listener: unknown) => () => void>(() => () => {});
  const openTab = vi.fn();
  const closeTab = vi.fn();
  const renameTabsForEntryRename = vi.fn();
  const setLastUsedExternalAppId = vi.fn();
  const repoFileTreePropsRef: { current: Record<string, unknown> | null } = {
    current: null,
  };

  const stateRef: {
    current: {
      selectedWorkspaceId: string;
      selectedProjectId?: string;
      workspaces: Array<{ id: string; worktreePath: string }>;
      fileTreeRefreshVersion: number;
      fileTreeChangedRelativePathsByWorktreePath: Record<string, string[]>;
      gitRefreshVersionByWorktreePath: Record<string, number>;
      selectedTabId: string;
      tabs: Array<Record<string, unknown>>;
      openTab: typeof openTab;
      closeTab: typeof closeTab;
      renameTabsForEntryRename: typeof renameTabsForEntryRename;
      setLastUsedExternalAppId: typeof setLastUsedExternalAppId;
      lastUsedExternalAppId?: string;
    };
  } = {
    current: {
      selectedWorkspaceId: "workspace-1",
      workspaces: [{ id: "workspace-1", worktreePath: "/tmp/repo" }],
      fileTreeRefreshVersion: 0,
      fileTreeChangedRelativePathsByWorktreePath: {},
      gitRefreshVersionByWorktreePath: {},
      selectedTabId: "",
      tabs: [],
      openTab,
      closeTab,
      renameTabsForEntryRename,
      setLastUsedExternalAppId,
    },
  };

  const workspaceStore = Object.assign(
    vi.fn((selector: (state: typeof stateRef.current) => unknown) => selector(stateRef.current)),
    { getState: () => stateRef.current },
  );

  const navState = () => ({
    activeProjectId: (stateRef.current.selectedProjectId as string) ?? "",
    activeWorkspaceId: (stateRef.current.selectedWorkspaceId as string) ?? "",
  });
  const navStore = Object.assign(
    vi.fn((selector: (state: { activeProjectId: string; activeWorkspaceId: string }) => unknown) =>
      selector(navState()),
    ),
    { getState: navState },
  );

  return {
    listFiles,
    listFilesBatch,
    searchFiles,
    readFile,
    createFile,
    createFolder,
    renameEntry,
    deleteEntry,
    openEntryInExternalApp,
    listDetectedExternalAppIds,
    readExternalClipboardSourcePaths,
    copyFiles,
    writeFileBase64,
    listGitChanges,
    subscribeWorkspaceGitChanged,
    openTab,
    closeTab,
    renameTabsForEntryRename,
    setLastUsedExternalAppId,
    repoFileTreePropsRef,
    stateRef,
    workspaceStore,
    navStore,
  };
});

vi.mock("@renderer/domains/files/daemon/daemonFileClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/files/daemon/daemonFileClient")>()),
  fileRpc: () => ({
    listFiles: (input: unknown) => mocks.listFiles(input),
    listFilesBatch: (input: ListFilesBatchInput) => mocks.listFilesBatch(input),
    searchFiles: (input: { workspaceId: string; query: string }) => mocks.searchFiles(input),
    readFile: (input: unknown) => mocks.readFile(input),
    writeFile: (input: unknown) => mocks.createFile(input),
    createFolder: (input: unknown) => mocks.createFolder(input),
    renameEntry: (input: unknown) => mocks.renameEntry(input),
    deleteEntry: (input: unknown) => mocks.deleteEntry(input),
  }),
}));

vi.mock("@renderer/domains/files/host/fileHost", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/files/host/fileHost")>()),
  openEntryInExternalApp: (input: unknown) => mocks.openEntryInExternalApp(input),
  listDetectedExternalAppIds: () => mocks.listDetectedExternalAppIds(),
  readExternalClipboardSourcePaths: () => mocks.readExternalClipboardSourcePaths(),
  copyFiles: (input: unknown) => mocks.copyFiles(input),
  writeFileBase64: (input: unknown) => mocks.writeFileBase64(input),
}));

vi.mock("@renderer/domains/git/commands/gitCommands", () => ({
  readDiff: vi.fn(),
  readCommitDiff: vi.fn(),
  readBranchComparisonDiff: vi.fn(),
  listGitChanges: (...args: unknown[]) => mocks.listGitChanges(...args),
  trackGitChanges: vi.fn(),
  unstageGitChanges: vi.fn(),
  revertGitChanges: vi.fn(),
  commitGitChanges: vi.fn(),
  getGitBranchStatus: vi.fn(),
  listGitCommitsToTarget: vi.fn(),
  listGitBranches: vi.fn(),
  getGitAuthorName: vi.fn(),
  pushGitBranch: vi.fn(),
  publishGitBranch: vi.fn(),
  subscribeWorkspaceGitChanged: (listener: unknown) => mocks.subscribeWorkspaceGitChanged(listener),
}));

vi.mock("@renderer/domains/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workspace")>();
  return {
    ...actual,
    get setLastUsedExternalAppId() {
      return mocks.setLastUsedExternalAppId;
    },
  };
});

vi.mock("@renderer/domains/workspace/state/workspaceLookups", async () =>
  (await import("@renderer/domains/workspace/state/workspaceLookups.testUtils")).createWorkspaceLookupsMock(
    () => mocks.workspaceStore.getState().workspaces as never,
  ),
);
vi.mock("@renderer/domains/project/state/projectStore", () => {
  const projectStore = (
    selector: (state: { lastUsedExternalAppId?: string; setLastUsedExternalAppId: (id: string) => void }) => unknown,
  ) =>
    selector({
      lastUsedExternalAppId: mocks.stateRef.current.lastUsedExternalAppId as string | undefined,
      setLastUsedExternalAppId: mocks.setLastUsedExternalAppId,
    });
  (
    projectStore as unknown as {
      getState: () => { lastUsedExternalAppId?: string; setLastUsedExternalAppId: (id: string) => void };
    }
  ).getState = () => ({
    lastUsedExternalAppId: mocks.stateRef.current.lastUsedExternalAppId as string | undefined,
    setLastUsedExternalAppId: mocks.setLastUsedExternalAppId,
  });
  return { projectStore, recordLastUsedExternalApp: mocks.setLastUsedExternalAppId };
});

vi.mock("@renderer/domains/session", () => ({
  sessionStore: { getState: () => ({ selectedOrganizationId: "org-1" }) },
}));

vi.mock("@renderer/domains/workbench/state/tabStore", () => ({
  tabStore: mocks.workspaceStore,
}));

vi.mock("@renderer/domains/workbench/state/workbenchNavigationStore", () => ({
  workbenchNavigationStore: mocks.navStore,
}));

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => "darwin",
}));

vi.mock("./file-tree", () => ({
  FileTree: (props: Record<string, unknown> & { files: string[] }) => {
    mocks.repoFileTreePropsRef.current = props;
    return <div data-testid="repo-file-tree">{props.files.length}</div>;
  },
}));

vi.mock("@renderer/domains/workbench", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workbench")>();
  const navState = () => ({
    activeProjectId: (mocks.stateRef.current.selectedProjectId as string) ?? "",
    activeWorkspaceId: (mocks.stateRef.current.selectedWorkspaceId as string) ?? "",
  });
  const navStore = Object.assign(
    vi.fn((selector: (state: { activeProjectId: string; activeWorkspaceId: string }) => unknown) =>
      selector(navState()),
    ),
    { getState: navState },
  );
  return {
    ...actual,
    workbenchNavigationStore: mocks.navStore,
    tabStore: mocks.workspaceStore,
    createFixedRuntimeLayer: vi.fn(() => ({
      register: vi.fn(),
      attach: vi.fn(),
      detach: vi.fn(),
      remove: vi.fn(),
      refresh: vi.fn(),
    })),
  };
});

vi.mock("@renderer/ui/components/ConfirmationDialog", () => ({
  ConfirmationDialog: ({
    open,
    title,
    description,
    confirmLabel,
    cancelLabel,
    onCancel,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    cancelLabel?: string;
    onCancel: () => void;
    onConfirm: () => void;
  }) =>
    open ? (
      <div data-testid="confirmation-dialog">
        <div>{title}</div>
        <div>{description}</div>
        <button type="button" onClick={onCancel}>
          {cancelLabel ?? "Cancel"}
        </button>
        <button type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    ) : null,
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, params?: { path?: string }) => {
      const translations: Record<string, string> = {
        "files.search.title": "Search files",
        "files.search.placeholder": "Search files...",
        "files.search.empty": "No matching files.",
        "files.actions.createFile": "Create File",
        "files.actions.createFolder": "Create Folder",
        "files.actions.rename": "Rename",
        "files.actions.delete": "Delete",
        "files.actions.copy": "Copy",
        "files.actions.cut": "Cut",
        "files.actions.paste": "Paste",
        "files.actions.copyPath": "Copy Path",
        "files.actions.copyRelativePath": "Copy Relative Path",
        "files.actions.refresh": "Refresh",
        "files.actions.openInFinder": "Open in Finder",
        "files.actions.openInExplorer": "Open in Explorer",
        "files.actions.openInExternalApp": "Open in...",
        "files.actions.openInExternalAppQuick": "Open in Cursor",
        "files.unsupported.title": "Unsupported file type",
        "files.unsupported.description": "This file type is not supported for editor tabs yet.",
        "files.delete.confirmFile": `Delete file '${params?.path ?? ""}'?`,
        "files.delete.confirmDirectory": `Delete folder '${params?.path ?? ""}' and all contents?`,
        "files.delete.confirmMultiple": `Delete ${(params as { count?: number })?.count ?? 0} items? This cannot be undone.`,
        "common.actions.deleting": "Deleting...",
      };

      return translations[key] ?? key;
    },
  }),
}));

function getFileTreeProps() {
  if (!mocks.repoFileTreePropsRef.current) {
    throw new Error("FileTree props were not captured.");
  }

  return mocks.repoFileTreePropsRef.current as {
    files: string[];
    ignoredPaths?: string[];
    gitChangesByPath?: Record<string, string>;
    expandedItems?: string[];
    selectionRequest?: {
      path: string;
      requestId: number;
      focus?: boolean;
    } | null;
    onExpandedItemsChange?: (items: string[]) => void;
    onEnsurePathLoaded?: (path: string) => Promise<void>;
    onSelectEntry?: (input: { path: string; isDirectory: boolean }) => void;
    onOpenEntry?: (input: { path: string; isDirectory: boolean }) => void;
    onCreateEntry?: (input: {
      path: string;
      isDirectory: boolean;
    }) => Promise<void>;
    onRenameEntry?: (path: string, nextName: string) => Promise<void>;
    onCopyEntry?: (path: string) => Promise<void>;
    onCutEntry?: (path: string) => Promise<void>;
    onPasteEntries?: (destinationPath: string) => Promise<void>;
    onItemContextMenu?: (request: TestFileTreeContextMenuRequest) => void;
    onUndoLastEntryOperation?: () => Promise<void>;
    onDeleteEntry?: (path: string) => Promise<void>;
  };
}

function asEntries(paths: string[], ignoredPaths: string[] = []) {
  const ignoredPathSet = new Set(ignoredPaths.map((path) => path.replace(/\/+$/, "")));
  return paths.map((path) => ({
    path,
    isIgnored: ignoredPathSet.has(path.replace(/\/+$/, "")),
  }));
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

describe("FileManagerView open in system file manager", () => {
  beforeEach(() => {
    mocks.subscribeWorkspaceGitChanged.mockImplementation(() => () => {});
    mocks.listDetectedExternalAppIds.mockRejectedValue(new Error("unavailable"));
    mocks.readExternalClipboardSourcePaths.mockResolvedValue({
      kind: "empty",
      sourcePaths: [],
      clipboardFormats: [],
      strategy: "test",
    });
    mocks.listFiles.mockResolvedValue({
      files: asEntries(["src/a.ts"]),
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("opens selected workspace entry in the host file manager", async () => {
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
    });

    getFileTreeProps().onItemContextMenu?.({
      mouseX: 30,
      mouseY: 20,
      basePath: "src",
      targetPath: "src/a.ts",
      targetIsDirectory: false,
      startCreateFile: () => {},
      startCreateFolder: () => {},
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open in Finder" }));

    await waitFor(() => {
      expect(mocks.openEntryInExternalApp).toHaveBeenCalledWith({
        workspaceWorktreePath: "/tmp/repo",
        appId: "system-file-manager",
        relativePath: "src/a.ts",
      });
    });
  });

  it("shows detected external apps directly in file context menu when host detection succeeds", async () => {
    mocks.listDetectedExternalAppIds.mockResolvedValue(["cursor", "jetbrains-webstorm"]);
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
      expect(mocks.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    getFileTreeProps().onItemContextMenu?.({
      mouseX: 30,
      mouseY: 20,
      basePath: "src",
      targetPath: "src/a.ts",
      targetIsDirectory: false,
      startCreateFile: () => {},
      startCreateFolder: () => {},
    });
    const openInMenuItem = await screen.findByRole("menuitem", {
      name: "Open in...",
    });
    fireEvent.mouseEnter(openInMenuItem);

    expect(await screen.findByRole("menuitem", { name: "Cursor" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "WebStorm" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "JetBrains" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Zed" })).toBeNull();
  });

  it("hides the file external-app submenu while app detection is still loading", async () => {
    const deferredDetectedAppIds = createDeferred<string[]>();
    mocks.listDetectedExternalAppIds.mockReturnValue(deferredDetectedAppIds.promise);
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
      expect(mocks.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    getFileTreeProps().onItemContextMenu?.({
      mouseX: 30,
      mouseY: 20,
      basePath: "src",
      targetPath: "src/a.ts",
      targetIsDirectory: false,
      startCreateFile: () => {},
      startCreateFolder: () => {},
    });

    expect(screen.queryByRole("menuitem", { name: "Open in..." })).toBeNull();
  });

  it("hides the file external-app submenu when detection succeeds with no matches", async () => {
    mocks.listDetectedExternalAppIds.mockResolvedValue([]);
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
      expect(mocks.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    getFileTreeProps().onItemContextMenu?.({
      mouseX: 30,
      mouseY: 20,
      basePath: "src",
      targetPath: "src/a.ts",
      targetIsDirectory: false,
      startCreateFile: () => {},
      startCreateFolder: () => {},
    });

    expect(screen.queryByRole("menuitem", { name: "Open in..." })).toBeNull();
  });

  it("falls back to the full file context menu when detection fails", async () => {
    mocks.listDetectedExternalAppIds.mockRejectedValue(new Error("boom"));
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
      expect(mocks.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    getFileTreeProps().onItemContextMenu?.({
      mouseX: 30,
      mouseY: 20,
      basePath: "src",
      targetPath: "src/a.ts",
      targetIsDirectory: false,
      startCreateFile: () => {},
      startCreateFolder: () => {},
    });
    const openInMenuItem = await screen.findByRole("menuitem", {
      name: "Open in...",
    });
    fireEvent.mouseEnter(openInMenuItem);

    expect(await screen.findByRole("menuitem", { name: "Cursor" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "JetBrains" })).toBeTruthy();
  });

  it("keeps the toolbar primary action on the file manager when no external app was used yet", async () => {
    mocks.listDetectedExternalAppIds.mockResolvedValue(["cursor"]);
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
      expect(mocks.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Open in Finder" }));

    await waitFor(() => {
      expect(mocks.openEntryInExternalApp).toHaveBeenCalledWith({
        workspaceWorktreePath: "/tmp/repo",
        appId: "system-file-manager",
        relativePath: "",
      });
    });
  });

  it("opens selected workspace entry in one external app preset", async () => {
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
    });

    getFileTreeProps().onItemContextMenu?.({
      mouseX: 30,
      mouseY: 20,
      basePath: "src",
      targetPath: "src/a.ts",
      targetIsDirectory: false,
      startCreateFile: () => {},
      startCreateFolder: () => {},
    });
    const openInMenuItem = await screen.findByRole("menuitem", {
      name: "Open in...",
    });
    fireEvent.mouseEnter(openInMenuItem);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Cursor" }));

    await waitFor(() => {
      expect(mocks.openEntryInExternalApp).toHaveBeenCalledWith({
        workspaceWorktreePath: "/tmp/repo",
        appId: "cursor",
        relativePath: "src/a.ts",
      });
      expect(mocks.setLastUsedExternalAppId).toHaveBeenCalledWith("org-1", "cursor");
    });
  });

  it("does not show one external-app action in empty-area context menu", async () => {
    render(<FileManagerView />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalled();
    });

    getFileTreeProps().onItemContextMenu?.({
      mouseX: 30,
      mouseY: 20,
      basePath: "",
      targetPath: "",
      targetIsDirectory: false,
      startCreateFile: () => {},
      startCreateFolder: () => {},
    });

    expect(screen.queryByRole("menuitem", { name: "Open in..." })).toBeNull();
  });
});
