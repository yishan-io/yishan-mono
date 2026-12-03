import { externalAppPreference, updatePreference } from "@renderer/domains/preferences";
import { writeClipboardText } from "@renderer/platform/clipboard";
import { daemonClient } from "@renderer/transport/daemon";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { type ExternalAppId, SYSTEM_FILE_MANAGER_APP_ID } from "../../../externalApps";
import { openWorkspaceFile as openFileSession } from "../../../fileSessionFlows";
import {
  copyEntries,
  createFile,
  createFolder,
  deleteEntry,
  moveEntry,
  writePayloads,
} from "../../../mutations/entryMutations";
import { resolveWorkspaceAbsolutePath } from "../fileTreeEntries";
import { getParentRelativePath, getPathName, joinRelativePath, normalizeRelativePath } from "../fileTreePaths";
import { type TreeClipboard, readPasteSource, readSystemPaths } from "./pasteSource";
import { useListing } from "./useListing";
import { type OperationResult, useOperationRunner } from "./useOperationRunner";

export type FileOperations = ReturnType<typeof useFileOperations>;

/** Leaves out paths inside another of `paths`: they go with it. */
function withoutNested(paths: string[]): string[] {
  return paths.filter((path) => !paths.some((other) => path.startsWith(`${other}/`)));
}

/** The text of a file, to restore it after it is deleted; null for a directory and for what is not text. */
async function readForUndo(workspaceId: string, path: string): Promise<string | null> {
  try {
    const { content } = await daemonClient.call("file.read", { workspaceId, path });
    return /[\0�]/.test(content) ? null : content;
  } catch {
    return null;
  }
}

/** The file tree's listing and everything that can be done to its entries. */
export function useFileOperations() {
  const listing = useListing();
  const { repoEntries, refresh, isCurrentListing } = listing;
  const workspaceId = listing.selectedWorkspaceId;
  const worktreePath = listing.selectedWorkspaceWorktreePath;
  const runner = useOperationRunner(isCurrentListing, refresh);
  const { run, attempt, select } = runner;
  const clipboardRef = useRef<TreeClipboard | null>(null);
  const isImportingRef = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another listing starts afresh
  useEffect(() => {
    clipboardRef.current = null;
    isImportingRef.current = false;
  }, [isCurrentListing]);

  const openWorkspaceFile = useCallback(
    (path: string, options?: { temporary?: boolean }) => {
      if (!isCurrentListing()) return;
      const isIgnored = repoEntries.find((entry) => entry.path === path)?.isIgnored ?? false;
      openFileSession({ workspaceId, path, preview: options?.temporary, isIgnored });
      select(path, false);
    },
    [isCurrentListing, repoEntries, select, workspaceId],
  );

  const revealFileInTree = useCallback((path: string) => select(normalizeRelativePath(path), false), [select]);

  const writes = useMemo(() => {
    const destination = (path: string) => ({ worktreePath, path });

    const move = (fromPath: string, toPath: string) => ({
      write: async ({ undoSteps }: OperationResult) => {
        await moveEntry(workspaceId, fromPath, toPath);
        undoSteps.push(() => moveEntry(workspaceId, toPath, fromPath));
      },
    });

    const onMoveEntries = (sourcePaths: string[], directoryPath: string) =>
      run({
        mode: "move",
        write: async (result) => {
          for (const fromPath of withoutNested(sourcePaths.map(normalizeRelativePath))) {
            const toPath = joinRelativePath(directoryPath, getPathName(fromPath));
            if (toPath === fromPath) continue;
            await move(fromPath, toPath).write(result);
            result.selectPath ??= toPath;
          }
        },
      });

    /** Runs an operation that ends with new entries, and selects the first. */
    const add = (mode: "copy" | "import", write: () => Promise<string[]>) =>
      run({
        mode,
        write: async (result) => {
          const [path] = await write();
          if (path?.startsWith(`${worktreePath}/`)) result.selectPath = path.slice(worktreePath.length + 1);
        },
      });

    /** Adds files from outside the workspace; a repeated request while one runs is ignored. */
    const importEntries = async (write: () => Promise<string[]>) => {
      if (isImportingRef.current) return;
      isImportingRef.current = true;
      await add("import", write);
      if (isCurrentListing()) isImportingRef.current = false;
    };

    const onDropExternalEntries = (sourcePaths: string[], directoryPath: string) =>
      importEntries(() => copyEntries(sourcePaths, destination(directoryPath)));

    const onPasteEntries = (directoryPath: string) =>
      attempt(async () => {
        const source = await readPasteSource(clipboardRef.current);
        if (!source || !isCurrentListing()) return;
        if (source.kind === "paths") return onDropExternalEntries(source.paths, directoryPath);
        if (source.kind === "payloads") {
          return importEntries(() => writePayloads(source.payloads, destination(directoryPath)));
        }
        if (source.mode === "copy") {
          const sourcePath = resolveWorkspaceAbsolutePath(worktreePath, source.path);
          return add("copy", () => copyEntries([sourcePath], destination(directoryPath)));
        }
        clipboardRef.current = null;
        return onMoveEntries([source.path], directoryPath);
      });

    const setClipboard = async (mode: TreeClipboard["mode"], path: string) => {
      const clipboard: TreeClipboard = { mode, path, systemPaths: null };
      clipboardRef.current = clipboard;
      clipboard.systemPaths = await readSystemPaths();
    };

    return {
      onCreateFile: (path: string) =>
        run({
          write: async ({ undoSteps }) => {
            await createFile(workspaceId, path);
            undoSteps.push(() => deleteEntry(workspaceId, path));
          },
          onDone: () => openFileSession({ workspaceId, path, content: "" }),
        }),
      onCreateFolder: (path: string) =>
        run({
          write: async ({ undoSteps }) => {
            await createFolder(workspaceId, path);
            undoSteps.push(() => deleteEntry(workspaceId, path));
          },
        }),
      onRenameEntry: (path: string, nextName: string) =>
        run(move(path, joinRelativePath(getParentRelativePath(path), nextName))),
      onMoveEntries,
      /** Deletes what it can; the first failure is shown. */
      onDeleteEntries: (paths: string[]) =>
        run({
          write: async ({ undoSteps }) => {
            const failures: unknown[] = [];
            for (const path of withoutNested(paths)) {
              const content = await readForUndo(workspaceId, path);
              try {
                await deleteEntry(workspaceId, path);
                if (content !== null) undoSteps.push(() => createFile(workspaceId, path, content));
              } catch (error) {
                failures.push(error);
              }
            }
            if (failures.length > 0) throw failures[0];
          },
        }),
      onCopyEntry: (path: string) => setClipboard("copy", path),
      onCutEntry: (path: string) => setClipboard("move", path),
      onPasteEntries,
      onDropExternalEntries,
    };
  }, [attempt, isCurrentListing, run, workspaceId, worktreePath]);

  const onCopyPath = (path: string) =>
    attempt(() => writeClipboardText(resolveWorkspaceAbsolutePath(worktreePath, path)));
  const onCopyRelativePath = (path: string) => attempt(() => writeClipboardText(path));
  const onOpenInFileManager = (path: string) =>
    attempt(async () => {
      await getDesktopHostBridge().apps.openEntry({
        workspaceWorktreePath: worktreePath,
        appId: SYSTEM_FILE_MANAGER_APP_ID,
        relativePath: path,
      });
    });
  const onOpenInExternalApp = ({ path, appId }: { path?: string; appId: ExternalAppId }) =>
    attempt(async () => {
      await getDesktopHostBridge().apps.openEntry({
        workspaceWorktreePath: worktreePath,
        appId,
        relativePath: path?.trim() || undefined,
      });
      await updatePreference(externalAppPreference, { lastUsedId: appId });
    });

  return {
    ...writes,
    repoFiles: listing.repoFiles,
    ignoredRepoPaths: listing.ignoredRepoPaths,
    ensurePathLoaded: listing.ensurePathLoaded,
    onRefresh: refresh,
    runningMode: runner.runningMode,
    error: runner.error,
    dismissError: runner.dismissError,
    selectionRequest: runner.selectionRequest,
    canPasteEntries: Boolean(worktreePath),
    canUndo: runner.canUndo,
    onUndo: runner.undo,
    openWorkspaceFile,
    revealFileInTree,
    onCopyPath,
    onCopyRelativePath,
    onOpenInFileManager,
    onOpenInExternalApp,
  };
}
