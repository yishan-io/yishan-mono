// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileManagerView } from "./FileManagerView";
import { emitFilesChanged } from "./daemonEvents.testUtils";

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
  const subscribeWorkspaceGitChanged = vi.fn<(listener: unknown) => () => void>(() => () => {});
  const openTab = vi.fn();
  const closeTab = vi.fn();
  const repoFileTreePropsRef: { current: Record<string, unknown> | null } = {
    current: null,
  };

  const stateRef: {
    current: {
      selectedWorkspaceId: string;
      workspaces: Array<{ id: string; localPath: string }>;
      selectedTabId: string;
      tabs: Array<Record<string, unknown>>;
      openTab: typeof openTab;
      closeTab: typeof closeTab;
    };
  } = {
    current: {
      selectedWorkspaceId: "workspace-1",
      workspaces: [{ id: "workspace-1", localPath: "/tmp/repo" }],
      selectedTabId: "",
      tabs: [],
      openTab,
      closeTab,
    },
  };

  const workspaceStore = Object.assign(
    vi.fn((selector: (state: typeof stateRef.current) => unknown) => selector(stateRef.current)),
    { getState: () => stateRef.current },
  );

  const navState = () => ({
    activeProjectId: ((stateRef.current as { selectedProjectId?: string }).selectedProjectId as string) ?? "",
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
    subscribeWorkspaceGitChanged,
    openTab,
    closeTab,
    repoFileTreePropsRef,
    stateRef,
    workspaceStore,
    navStore,
  };
});

vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({
    apps: {
      openEntry: (input: unknown) => mocks.openEntryInExternalApp(input),
      list: () => mocks.listDetectedExternalAppIds(),
    },
    clipboard: {
      readFiles: () => mocks.readExternalClipboardSourcePaths(),
    },
    files: {
      copy: (input: unknown) => mocks.copyFiles(input),
      writeBase64: (input: unknown) => mocks.writeFileBase64(input),
    },
  }),
}));

vi.mock("@renderer/transport/daemon/events", () => import("./daemonEvents.testUtils"));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.search": (input: { workspaceId: string; query: string }) => mocks.searchFiles(input),
    "file.read": (input: unknown) => mocks.readFile(input),
    "file.write": (input: unknown) => mocks.createFile(input),
    "file.mkdir": (input: unknown) => mocks.createFolder(input),
    "file.move": (input: unknown) => mocks.renameEntry(input),
    "file.delete": (input: unknown) => mocks.deleteEntry(input),
  });
});

vi.mock("@renderer/domains/files/queries/listFiles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/files/queries/listFiles")>()),
  listFiles: (input: unknown) => mocks.listFiles(input),
  listFilesBatch: (input: ListFilesBatchInput) => mocks.listFilesBatch(input),
}));

vi.mock("@renderer/domains/workspace/queries/workspaceLookups", async () =>
  (await import("@renderer/domains/workspace/queries/lookupsMock.testUtils")).createWorkspaceLookupsMock(
    () => mocks.workspaceStore.getState().workspaces as never,
  ),
);

vi.mock("@renderer/domains/workspace/state/workspaceStore", () => ({
  workspaceStore: mocks.navStore,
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

vi.mock("@renderer/ui/runtimeLayer/createFixedRuntimeLayer", () => ({
  createFixedRuntimeLayer: vi.fn(() => ({
    register: vi.fn(),
    attach: vi.fn(),
    detach: vi.fn(),
    remove: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@renderer/ui/common/ConfirmDialog", () => ({
  ConfirmDialog: ({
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

describe("FileManagerView file loading", () => {
  beforeEach(() => {
    mocks.subscribeWorkspaceGitChanged.mockImplementation(() => () => {});
    mocks.readExternalClipboardSourcePaths.mockResolvedValue({
      kind: "empty",
      sourcePaths: [],
      clipboardFormats: [],
      strategy: "test",
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads all files recursively in a single call", async () => {
    mocks.listFiles.mockResolvedValue({
      files: asEntries(["src/", "src/index.ts", "docs/", "docs/guide.md", "README.md"]),
    });

    render(<FileManagerView useChangeKinds={() => ({})} />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        recursive: true,
      });
    });

    expect(mocks.listFiles).toHaveBeenCalledTimes(1);
    expect(getFileTreeProps().files).toEqual(
      expect.arrayContaining(["src/", "src/index.ts", "docs/", "docs/guide.md", "README.md"]),
    );
  });

  type RefreshPhase = "initial" | "refreshed";
  type PhaseResponses = {
    recursive: Array<{ path: string; isIgnored: boolean }>;
    shallow?: Array<{ path: string; isIgnored: boolean }>;
  };
  type RefreshScenario = {
    name: string;
    initial: PhaseResponses;
    refreshed: PhaseResponses;
    initialFiles: string[];
    /** Directory loaded lazily before the refresh, and the tree expected right after. */
    ensure?: { path: string; files: string[] };
    trigger: { kind: "event"; changedPaths?: string[] } | { kind: "button" };
    finalFiles?: string[];
    finalIgnored?: string[];
  };

  const refreshScenarios: RefreshScenario[] = [
    {
      name: "keeps a renamed descendant while its old name is reported changed",
      initial: { recursive: asEntries(["src/", "src/new-name.ts"]), shallow: asEntries(["src/new-name.ts"]) },
      refreshed: { recursive: asEntries(["src/", "src/new-name.ts"]), shallow: asEntries(["src/new-name.ts"]) },
      initialFiles: ["src/", "src/new-name.ts"],
      ensure: { path: "src", files: ["src/", "src/new-name.ts"] },
      trigger: { kind: "event", changedPaths: ["src/old-name.ts", "src/new-name.ts"] },
      finalFiles: ["src/", "src/new-name.ts"],
    },
    {
      name: "evicts stale .my-context direct children when the lazy listing omits them",
      initial: {
        recursive: asEntries([".my-context/", ".my-context/old.md"]),
        shallow: asEntries([".my-context/sub/", ".my-context/sub/moved.md"]),
      },
      refreshed: {
        recursive: asEntries([".my-context/", ".my-context/old.md"]),
        shallow: asEntries([".my-context/sub/", ".my-context/sub/moved.md"]),
      },
      initialFiles: [".my-context/", ".my-context/old.md"],
      ensure: { path: ".my-context", files: [".my-context/", ".my-context/sub/", ".my-context/sub/moved.md"] },
      trigger: { kind: "event", changedPaths: [".my-context", ".my-context/sub"] },
      finalFiles: [".my-context/", ".my-context/sub/", ".my-context/sub/moved.md"],
    },
    {
      name: "keeps loaded descendants when the recursive root list only includes the parent directory",
      initial: {
        recursive: asEntries([".opencode/"]),
        shallow: asEntries([".opencode/agents/", ".opencode/agents/main.md"]),
      },
      refreshed: {
        recursive: asEntries([".opencode/"]),
        shallow: asEntries([".opencode/agents/", ".opencode/agents/main.md"]),
      },
      initialFiles: [".opencode/"],
      ensure: { path: ".opencode", files: [".opencode/", ".opencode/agents/", ".opencode/agents/main.md"] },
      trigger: { kind: "event" },
      finalFiles: [".opencode/", ".opencode/agents/", ".opencode/agents/main.md"],
    },
    {
      name: "removes the stale old filename after an external mv a.txt -> b.txt",
      initial: { recursive: asEntries(["src/", "src/a.txt"]), shallow: asEntries(["src/", "src/a.txt"]) },
      refreshed: { recursive: asEntries(["src/", "src/b.txt"]), shallow: asEntries(["src/", "src/b.txt"]) },
      initialFiles: ["src/", "src/a.txt"],
      ensure: { path: "src", files: ["src/", "src/a.txt"] },
      trigger: { kind: "event", changedPaths: ["src/a.txt", "src/b.txt"] },
      finalFiles: ["src/", "src/b.txt"],
    },
    {
      // Regression: "src" was never loaded, so the refresh falls back to the root
      // listing, which is authoritative and must not be merged with stale entries.
      name: "removes a deleted file when its parent directory was not explicitly loaded",
      initial: { recursive: asEntries(["src/", "src/foo.ts", "src/bar.ts"]) },
      refreshed: { recursive: asEntries(["src/", "src/bar.ts"]) },
      initialFiles: ["src/", "src/bar.ts", "src/foo.ts"],
      trigger: { kind: "event", changedPaths: ["src/foo.ts"] },
      finalFiles: ["src/", "src/bar.ts"],
    },
    {
      name: "fully replaces deep .my-context entries on a manual refresh",
      initial: { recursive: asEntries([".my-context/", ".my-context/sub/", ".my-context/sub/old.md"]) },
      refreshed: { recursive: asEntries([".my-context/", ".my-context/new.md"]) },
      initialFiles: [".my-context/", ".my-context/sub/", ".my-context/sub/old.md"],
      trigger: { kind: "button" },
      finalFiles: [".my-context/", ".my-context/new.md"],
    },
    {
      name: "keeps the ignored marker stable across inconsistent refresh payloads",
      initial: { recursive: asEntries([".opencode/"], [".opencode/"]) },
      refreshed: { recursive: asEntries([".opencode/"]) },
      initialFiles: [".opencode/"],
      trigger: { kind: "event" },
      finalIgnored: [".opencode/"],
    },
  ];

  it.each(refreshScenarios)("$name", async (scenario) => {
    let phase: RefreshPhase = "initial";
    mocks.listFiles.mockImplementation(
      async (input: { workspaceId: string; relativePath?: string; recursive?: boolean }) => {
        const responses = scenario[phase];
        if (input.recursive === false && input.relativePath === scenario.ensure?.path) {
          return { files: responses.shallow ?? [] };
        }

        return { files: input.recursive ? responses.recursive : [] };
      },
    );
    const currentFiles = () => (mocks.repoFileTreePropsRef.current?.files as string[]) ?? [];

    const { rerender } = render(<FileManagerView useChangeKinds={() => ({})} />);
    await waitFor(() => expect(currentFiles()).toEqual(scenario.initialFiles));

    if (scenario.ensure) {
      await getFileTreeProps().onEnsurePathLoaded?.(scenario.ensure.path);
      await waitFor(() => expect(currentFiles()).toEqual(scenario.ensure?.files));
    }

    phase = "refreshed";
    if (scenario.trigger.kind === "button") {
      fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    } else {
      emitFilesChanged("workspace-1", scenario.trigger.changedPaths);
      rerender(<FileManagerView useChangeKinds={() => ({})} />);
    }

    if (scenario.finalFiles) {
      await waitFor(() => expect(currentFiles()).toEqual(scenario.finalFiles));
    }
    if (scenario.finalIgnored) {
      await waitFor(() =>
        expect(getFileTreeProps().ignoredPaths ?? []).toEqual(expect.arrayContaining(scenario.finalIgnored ?? [])),
      );
    }
  });

  it("includes ignored directories in the initial recursive load", async () => {
    mocks.listFiles.mockResolvedValue({
      files: asEntries(["node_modules/", "node_modules/pkg/index.js", "src/", "src/index.ts"], ["node_modules/"]),
    });

    render(<FileManagerView useChangeKinds={() => ({})} />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        recursive: true,
      });
    });

    expect(getFileTreeProps().files).toEqual(
      expect.arrayContaining(["node_modules/", "node_modules/pkg/index.js", "src/", "src/index.ts"]),
    );
  });

  it("includes .my-context files in the initial recursive load", async () => {
    mocks.listFiles.mockResolvedValue({
      files: asEntries([
        ".my-context/",
        ".my-context/brief.md",
        ".my-context/notes/",
        ".my-context/notes/todo.md",
        "src/",
        "src/index.ts",
      ]),
    });

    render(<FileManagerView useChangeKinds={() => ({})} />);

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        recursive: true,
      });
    });

    expect(getFileTreeProps().files).toEqual(
      expect.arrayContaining([".my-context/", ".my-context/brief.md", ".my-context/notes/todo.md"]),
    );
  });

  it("loads shallow directory contents when directory immediate children are ignored", async () => {
    mocks.listFiles.mockImplementation(
      async (input: {
        workspaceId: string;
        relativePath?: string;
        recursive?: boolean;
      }) => {
        if (input.recursive === false && input.relativePath === "src") {
          return {
            files: asEntries(["src/.cache/", "src/.cache/nested/"], ["src/.cache/", "src/.cache/nested/"]),
          };
        }

        if (input.recursive === true && input.relativePath === "src") {
          return {
            files: asEntries(
              ["src/.cache/", "src/.cache/nested/", "src/.cache/nested/keep.ts", "src/.cache/nested/ignore.log"],
              ["src/.cache/", "src/.cache/nested/", "src/.cache/nested/ignore.log"],
            ),
          };
        }

        if (input.recursive) {
          return { files: asEntries(["src/"]) };
        }

        return { files: asEntries([]) };
      },
    );

    render(<FileManagerView useChangeKinds={() => ({})} />);

    await waitFor(() => {
      expect((mocks.repoFileTreePropsRef.current?.files as string[]) ?? []).toEqual(["src/"]);
    });

    await getFileTreeProps().onEnsurePathLoaded?.("src");

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        relativePath: "src",
        recursive: false,
        includeFreshness: true,
      });
      expect((mocks.repoFileTreePropsRef.current?.files as string[]) ?? []).toEqual(["src/"]);
    });
  });

  it("keeps collapsed directory when shallow response only echoes the directory", async () => {
    mocks.listFiles.mockImplementation(
      async (input: {
        workspaceId: string;
        relativePath?: string;
        recursive?: boolean;
      }) => {
        if (input.recursive === false && input.relativePath === ".opencode") {
          return {
            files: asEntries([".opencode/"]),
          };
        }

        if (input.recursive === true && input.relativePath === ".opencode") {
          return {
            files: asEntries([".opencode/", ".opencode/agents/", ".opencode/agents/main.md"]),
          };
        }

        if (input.recursive) {
          return { files: asEntries([".opencode/"]) };
        }

        return { files: asEntries([]) };
      },
    );

    render(<FileManagerView useChangeKinds={() => ({})} />);

    await waitFor(() => {
      expect((mocks.repoFileTreePropsRef.current?.files as string[]) ?? []).toEqual([".opencode/"]);
    });

    await getFileTreeProps().onEnsurePathLoaded?.(".opencode");

    await waitFor(() => {
      expect(mocks.listFiles).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        relativePath: ".opencode",
        recursive: false,
        includeFreshness: true,
      });
      expect((mocks.repoFileTreePropsRef.current?.files as string[]) ?? []).toEqual([".opencode/"]);
    });
  });
});
