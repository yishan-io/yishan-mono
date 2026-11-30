import { projectStore } from "@renderer/domains/project";
import { sessionStore } from "@renderer/domains/session";
import type { WorkbenchTab } from "@renderer/domains/workbench";
import { writeClipboardText } from "@renderer/platform/clipboard";
import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { useCallback, useRef } from "react";
import { fileRpc } from "../../../daemon/daemonFileClient";
import { type ExternalAppId, SYSTEM_FILE_MANAGER_APP_ID, type WorkspaceFileEntry } from "../../../externalApps";
import { openWorkspaceFile as openFileSession } from "../../../fileSessionFlows";
import { fileSessionStore } from "../../../state/fileSessionStore";
import { resolveWorkspaceAbsolutePath } from "../fileTreeEntries";
import type { FileTreeUndoAction } from "../operations/useFileTreeUndo";
import { isDeletedPathDirectory, resolveDiffTabIdsToCloseAfterDelete } from "../rightPaneDelete";

const alwaysCurrent = () => true;

type UseFileTreeCrudInput = {
  isCurrentListing?: () => boolean;
  selectedWorkspaceWorktreePath: string | undefined;
  selectedWorkspaceId: string | undefined;
  tabs: WorkbenchTab[];
  repoFiles: string[];
  /** Full entry list from the daemon — used to look up isIgnored at tab-open time. */
  repoEntries: WorkspaceFileEntry[];
  /** Closes a tab that is not a file session (a diff of a deleted file). */
  closeTab: (tabId: string) => void;
  /** Renames the diff tabs of a renamed path (file tabs follow their sessions). */
  renameTabsForEntryRename: (workspaceId: string, fromPath: string, toPath: string) => void;
  loadAllRepoFiles: () => Promise<string[]>;
  pushUndoAction: (action: FileTreeUndoAction) => void;
  requestFileTreeSelection: (path: string | null, focus?: boolean) => void;
};

export function useFileTreeCrud({
  isCurrentListing = alwaysCurrent,
  selectedWorkspaceWorktreePath,
  selectedWorkspaceId,
  tabs,
  repoFiles,
  repoEntries,
  closeTab,
  renameTabsForEntryRename,
  loadAllRepoFiles,
  pushUndoAction,
  requestFileTreeSelection,
}: UseFileTreeCrudInput) {
  const isDeletingEntryRef = useRef(false);

  const openWorkspaceFile = useCallback(
    (path: string, options?: { temporary?: boolean }) => {
      if (!isCurrentListing() || !selectedWorkspaceWorktreePath) {
        return;
      }

      const isIgnored = repoEntries.find((entry) => entry.path === path)?.isIgnored ?? false;
      openFileSession({ workspaceId: selectedWorkspaceId, path, preview: options?.temporary, isIgnored });
      requestFileTreeSelection(path, false);
    },
    [isCurrentListing, repoEntries, requestFileTreeSelection, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const handleDeleteEntry = useCallback(
    async (targetPath: string) => {
      if (!isCurrentListing() || !targetPath || !selectedWorkspaceWorktreePath || isDeletingEntryRef.current) {
        return;
      }

      isDeletingEntryRef.current = true;
      const targetIsDirectory = isDeletedPathDirectory(repoFiles, targetPath);

      try {
        let deleteUndoAction: FileTreeUndoAction | null = null;
        if (!targetIsDirectory) {
          try {
            const response = await fileRpc().readFile({
              workspaceId: selectedWorkspaceId ?? "",
              relativePath: targetPath,
            });
            if (!isCurrentListing()) return;

            deleteUndoAction = {
              kind: "delete-file",
              path: targetPath,
              content: response.content,
            };
          } catch (error) {
            console.warn("Failed to capture file content for undo before delete", error);
          }
        }

        await fileRpc().deleteEntry({
          workspaceId: selectedWorkspaceId ?? "",
          relativePath: targetPath,
        });
        if (!isCurrentListing()) return;

        fileSessionStore.getState().removeUnderPath(selectedWorkspaceId ?? "", targetPath, targetIsDirectory);
        for (const tabId of resolveDiffTabIdsToCloseAfterDelete(tabs, targetPath, targetIsDirectory)) {
          closeTab(tabId);
        }

        if (deleteUndoAction) {
          pushUndoAction(deleteUndoAction);
        }

        await loadAllRepoFiles();
      } catch (error) {
        console.error("Failed to delete workspace entry", error);
      } finally {
        isDeletingEntryRef.current = false;
      }
    },
    [
      isCurrentListing,
      closeTab,
      loadAllRepoFiles,
      pushUndoAction,
      repoFiles,
      selectedWorkspaceId,
      selectedWorkspaceWorktreePath,
      tabs,
    ],
  );

  const onCreateFile = useCallback(
    async (path: string) => {
      if (!isCurrentListing() || !selectedWorkspaceWorktreePath) {
        return;
      }

      try {
        await fileRpc().writeFile({
          workspaceId: selectedWorkspaceId ?? "",
          relativePath: path,
          content: "",
        });
        if (!isCurrentListing()) return;

        await loadAllRepoFiles();
        if (!isCurrentListing()) return;

        openFileSession({ workspaceId: selectedWorkspaceId, path, content: "" });
        pushUndoAction({
          kind: "create-file",
          path,
        });
      } catch (error) {
        console.error("Failed to create workspace file", error);
      }
    },
    [isCurrentListing, pushUndoAction, loadAllRepoFiles, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const onCreateFolder = useCallback(
    async (path: string) => {
      if (!isCurrentListing() || !selectedWorkspaceWorktreePath) {
        return;
      }

      try {
        await fileRpc().createFolder({
          workspaceId: selectedWorkspaceId ?? "",
          relativePath: path,
        });
        if (!isCurrentListing()) return;

        pushUndoAction({
          kind: "create-folder",
          path,
        });
        await loadAllRepoFiles();
      } catch (error) {
        console.error("Failed to create workspace folder", error);
      }
    },
    [isCurrentListing, loadAllRepoFiles, pushUndoAction, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const onRenameEntry = useCallback(
    async (path: string, nextName: string) => {
      if (!isCurrentListing() || !selectedWorkspaceWorktreePath) {
        return;
      }

      const segments = path.split("/").filter(Boolean);
      if (segments.length === 0) {
        return;
      }

      const parentPath = segments.slice(0, -1).join("/");
      const targetPath = parentPath ? `${parentPath}/${nextName}` : nextName;

      try {
        await fileRpc().renameEntry({
          workspaceId: selectedWorkspaceId ?? "",
          fromRelativePath: path,
          toRelativePath: targetPath,
        });
        if (!isCurrentListing()) return;

        fileSessionStore.getState().renamePath(selectedWorkspaceId ?? "", path, targetPath);
        renameTabsForEntryRename(selectedWorkspaceId ?? "", path, targetPath);

        pushUndoAction({
          kind: "rename",
          fromPath: path,
          toPath: targetPath,
        });
        await loadAllRepoFiles();
      } catch (error) {
        console.error("Failed to rename workspace entry", error);
      }
    },
    [
      isCurrentListing,
      pushUndoAction,
      loadAllRepoFiles,
      renameTabsForEntryRename,
      selectedWorkspaceId,
      selectedWorkspaceWorktreePath,
    ],
  );

  const onCopyPath = useCallback(
    async (path: string) => {
      if (!isCurrentListing() || !selectedWorkspaceWorktreePath) {
        return;
      }

      try {
        const absolutePath = resolveWorkspaceAbsolutePath(selectedWorkspaceWorktreePath, path);
        await writeClipboardText(absolutePath);
      } catch (error) {
        console.error("Failed to copy workspace entry path", error);
      }
    },
    [isCurrentListing, selectedWorkspaceWorktreePath],
  );

  const onCopyRelativePath = useCallback(async (path: string) => {
    try {
      await writeClipboardText(path);
    } catch (error) {
      console.error("Failed to copy workspace entry relative path", error);
    }
  }, []);

  const onOpenInFileManager = useCallback(
    async (path: string) => {
      if (!isCurrentListing() || !selectedWorkspaceWorktreePath) {
        return;
      }

      try {
        await getDesktopHostBridge().openEntryInExternalApp({
          workspaceWorktreePath: selectedWorkspaceWorktreePath,
          appId: SYSTEM_FILE_MANAGER_APP_ID,
          relativePath: path,
        });
      } catch (error) {
        console.error("Failed to open workspace entry in file manager", error);
      }
    },
    [isCurrentListing, selectedWorkspaceWorktreePath],
  );

  const onOpenInExternalApp = useCallback(
    async (input: { path?: string; appId: ExternalAppId }) => {
      if (!isCurrentListing() || !selectedWorkspaceWorktreePath) {
        return;
      }

      const selectedOrganizationId = sessionStore.getState().selectedOrganizationId ?? "";

      try {
        await getDesktopHostBridge().openEntryInExternalApp({
          workspaceWorktreePath: selectedWorkspaceWorktreePath,
          appId: input.appId,
          relativePath: input.path?.trim() || undefined,
        });
        if (!isCurrentListing()) return;
        projectStore.getState().setLastUsedExternalAppId(selectedOrganizationId, input.appId);
      } catch (error) {
        console.error("Failed to open workspace entry in external app", error);
      }
    },
    [isCurrentListing, selectedWorkspaceWorktreePath],
  );

  return {
    openWorkspaceFile,
    handleDeleteEntry,
    onCreateFile,
    onCreateFolder,
    onRenameEntry,
    onCopyPath,
    onCopyRelativePath,
    onOpenInFileManager,
    onOpenInExternalApp,
  };
}
