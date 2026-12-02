import { Box } from "@mui/material";
import { useContextMenuState } from "@renderer/hooks/useContextMenuState";
import { useSuppressNativeContextMenuWhileOpen } from "@renderer/hooks/useSuppressNativeContextMenuWhileOpen";
import { getRendererPlatform } from "@renderer/platform/platform";
import { ContextMenu } from "@renderer/ui/common/ContextMenu";
import { FileTree } from "./file-tree";
import { FileTreeToolbar } from "./file-tree/FileTreeToolbar";
import type { FileTreeContextMenuRequest } from "./file-tree/types";

import { useWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { FileOperationStatus } from "@renderer/ui/file/FileOperationStatus";
import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { fileTreeStore } from "../../state/fileTreeStore";
import { FileDeletionFeedback } from "./FileDeletionFeedback";
import { useFileTreeContextMenuItems } from "./menus/useFileTreeContextMenuItems";
import { useFileTreeCreateEntryRequest } from "./operations/useFileTreeCreateEntryRequest";
import { useFileTreeGitChanges } from "./operations/useFileTreeGitChanges";
import { useFileTreeOperations } from "./operations/useFileTreeOperations";
import { useFileTreeSignalHandlers } from "./operations/useFileTreeSignalHandlers";
import { useFileDeletionConfirmation } from "./useFileDeletionConfirmation";
import { useFileTreeExternalApps } from "./useFileTreeExternalApps";
import { useFileTreeReveal } from "./useFileTreeReveal";

type FileManagerViewProps = Record<string, never>;

/** Renders file tree + quick-open and delegates file operations to useFileTreeOperations. */
export function FileManagerView(_props: FileManagerViewProps) {
  const { t } = useTranslation();
  const ops = useFileTreeOperations();
  const rendererPlatform = getRendererPlatform();
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const selectedWorkspace = useWorkspace(selectedWorkspaceId);
  const selectedWorkspaceWorktreePath = selectedWorkspace?.localPath ?? "";
  const isSelectedWorkspaceActive = selectedWorkspace?.state === undefined || selectedWorkspace.state === "active";
  const gitStatusVersion = fileTreeStore((state) =>
    selectedWorkspaceWorktreePath ? (state.gitStatusVersionByWorktreePath[selectedWorkspaceWorktreePath] ?? 0) : 0,
  );
  const {
    canOpenInExternalApp,
    externalAppMenuEntries,
    lastUsedExternalAppPreset: filteredLastUsedWorkspaceExternalAppPreset,
    toolbarAppPreset,
    setFileManagerLastUsed,
  } = useFileTreeExternalApps(rendererPlatform);

  const { createEntryRequest, requestCreateFile, requestCreateFolder } = useFileTreeCreateEntryRequest();
  const {
    menu: contextMenu,
    openMenu: openContextMenu,
    closeMenu: closeContextMenu,
    isOpen: hasOpenContextMenu,
  } = useContextMenuState<FileTreeContextMenuRequest>();

  const selectedEntryPath = fileTreeStore((state) => state.selectedEntryPath);
  const selectedEntryIsDirectory = selectedEntryPath ? ops.repoFiles.some((p) => p === `${selectedEntryPath}/`) : false;
  const {
    pendingFileDeletion,
    pendingFileDeletionDescriptionKey,
    isDeletingEntry,
    handleRequestFileDeletion,
    handleRequestMultiFileDeletion,
    handleCancelFileDeletion,
    handleConfirmFileDeletion,
    deletionError,
    clearDeletionError,
  } = useFileDeletionConfirmation({
    repoFiles: ops.repoFiles,
    deleteEntry: ops.onDeleteEntry,
  });
  const createEntryBasePath = selectedEntryPath
    ? selectedEntryIsDirectory
      ? selectedEntryPath
      : selectedEntryPath.split("/").slice(0, -1).join("/")
    : "";
  const deleteSelectionRequestId = fileTreeStore((state) => state.deleteSelectionRequestId);
  const undoRequestId = fileTreeStore((state) => state.undoRequestId);
  const expandedItemsByWorkspaceId = fileTreeStore((state) => state.expandedFileTreeItemsByWorkspaceId);
  useFileTreeReveal({ selectedWorkspaceId, revealFileInTree: ops.revealFileInTree });

  const expandedItems = selectedWorkspaceId ? (expandedItemsByWorkspaceId[selectedWorkspaceId] ?? []) : [];

  /** Stores the current workspace's expanded directory list so it can be restored on switch-back. */
  const handleExpandedItemsChange = useCallback(
    (items: string[]) => {
      if (!selectedWorkspaceId) {
        return;
      }

      fileTreeStore.getState().setExpandedFileTreeItems(selectedWorkspaceId, items);
    },
    [selectedWorkspaceId],
  );

  useEffect(() => {
    return () => {
      fileTreeStore.getState().setSelectedEntryPath("");
    };
  }, []);

  useSuppressNativeContextMenuWhileOpen(hasOpenContextMenu);

  const visibleTreeFiles = ops.repoFiles;
  const gitChangesByPath = useFileTreeGitChanges({
    selectedWorkspaceId,
    selectedWorkspaceWorktreePath,
    isWorkspaceActive: isSelectedWorkspaceActive,
    gitStatusVersion,
  });

  useEffect(() => {
    if (!ops.fileTreeSelectionRequest?.path) {
      return;
    }

    fileTreeStore.getState().setSelectedEntryPath(ops.fileTreeSelectionRequest.path);
  }, [ops.fileTreeSelectionRequest]);

  useFileTreeSignalHandlers({
    selectedEntryPath,
    deleteSelectionRequestId,
    undoRequestId,
    canUndoLastEntryOperation: ops.canUndoLastEntryOperation,
    handleRequestFileDeletion,
    onUndoLastEntryOperation: ops.onUndoLastEntryOperation,
  });

  const requestFileDeletion = useCallback(
    async (path: string) => {
      handleRequestFileDeletion(path);
    },
    [handleRequestFileDeletion],
  );

  const confirmFileDeletion = useCallback(async () => {
    await handleConfirmFileDeletion();
  }, [handleConfirmFileDeletion]);

  const fileOperationModeLabel = ops.fileOperationState
    ? t(`files.operations.modes.${ops.fileOperationState.mode}`)
    : "";

  const { items: contextMenuItems, anchorPosition: contextMenuAnchorPosition } = useFileTreeContextMenuItems({
    t,
    rendererPlatform,
    contextMenu,
    closeContextMenu,
    canOpenInExternalApp,
    lastUsedWorkspaceExternalAppPreset: filteredLastUsedWorkspaceExternalAppPreset,
    externalAppMenuEntries,
    canPasteEntries: ops.canPasteEntries,
    handlers: {
      onCreateFile: ops.onCreateFile,
      onCreateFolder: ops.onCreateFolder,
      onRenameEntry: ops.onRenameEntry,
      onDeleteEntry: requestFileDeletion,
      onDeleteMultipleEntries: handleRequestMultiFileDeletion,
      onCopyPath: ops.onCopyPath,
      onCopyRelativePath: ops.onCopyRelativePath,
      onOpenInFileManager: ops.onOpenInFileManager,
      onOpenInExternalApp: ops.onOpenInExternalApp,
      onCopyEntry: ops.onCopyEntry,
      onCutEntry: ops.onCutEntry,
      onPasteEntries: ops.onPasteEntries,
    },
  });

  const fileOperationProgressText = ops.fileOperationState
    ? ops.fileOperationState.currentPath
      ? t("files.operations.progressWithPath", {
          mode: fileOperationModeLabel,
          processed: ops.fileOperationState.processed,
          total: ops.fileOperationState.total,
          path: ops.fileOperationState.currentPath,
        })
      : t("files.operations.progress", {
          mode: fileOperationModeLabel,
          processed: ops.fileOperationState.processed,
          total: ops.fileOperationState.total,
        })
    : "";

  return (
    <Box
      sx={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <FileOperationStatus
        operationState={ops.fileOperationState}
        operationError={ops.fileOperationError}
        progressText={fileOperationProgressText}
      />
      <FileTreeToolbar
        createFileActionLabel={t("files.actions.createFile")}
        createFolderActionLabel={t("files.actions.createFolder")}
        refreshActionLabel={t("files.actions.refresh")}
        canCreateFile={Boolean(ops.onCreateFile)}
        canCreateFolder={Boolean(ops.onCreateFolder)}
        canRefresh={Boolean(ops.onRefresh)}
        onCreateFile={() => {
          requestCreateFile(createEntryBasePath);
        }}
        onCreateFolder={() => {
          requestCreateFolder(createEntryBasePath);
        }}
        onRefresh={() => {
          void ops.onRefresh?.();
        }}
        canOpenInExternalApp={canOpenInExternalApp}
        lastUsedWorkspaceExternalAppPreset={toolbarAppPreset}
        openInAppLabel={t("files.actions.openInExternalApp")}
        externalAppMenuEntries={externalAppMenuEntries}
        openInFileManagerLabel={
          rendererPlatform === "win32" ? t("files.actions.openInExplorer") : t("files.actions.openInFinder")
        }
        onOpenInExternalApp={(appId) => {
          setFileManagerLastUsed(false);
          void ops.onOpenInExternalApp({ appId });
        }}
        onOpenInFileManager={() => {
          setFileManagerLastUsed(true);
          void ops.onOpenInFileManager(selectedEntryPath || "");
        }}
      />
      <FileTree
        files={visibleTreeFiles}
        gitChangesByPath={gitChangesByPath}
        ignoredPaths={ops.ignoredRepoPaths}
        expandedItems={expandedItems}
        worktreePath={selectedWorkspaceWorktreePath || undefined}
        selectionRequest={ops.fileTreeSelectionRequest}
        createEntryRequest={createEntryRequest}
        onExpandedItemsChange={handleExpandedItemsChange}
        onEnsurePathLoaded={ops.ensurePathLoaded}
        onSelectEntry={({ path, isDirectory, isMultiSelectOperation }) => {
          fileTreeStore.getState().setSelectedEntryPath(path);
          if (isDirectory || isMultiSelectOperation) {
            return;
          }

          ops.openWorkspaceFile(path, { temporary: true });
        }}
        onOpenEntry={({ path, isDirectory }) => {
          if (isDirectory) {
            return;
          }

          ops.openWorkspaceFile(path);
        }}
        onCreateEntry={async ({ path, isDirectory }) => {
          if (isDirectory) {
            await ops.onCreateFolder(path);
            return;
          }

          await ops.onCreateFile(path);
        }}
        onRenameEntry={ops.onRenameEntry}
        onDeleteEntry={requestFileDeletion}
        onCopyEntry={ops.onCopyEntry}
        onCutEntry={ops.onCutEntry}
        canPasteEntries={ops.canPasteEntries}
        onPasteEntries={ops.onPasteEntries}
        onDropExternalEntries={ops.onDropExternalEntries}
        onMoveEntries={ops.onMoveEntries}
        canUndoLastEntryOperation={ops.canUndoLastEntryOperation}
        onUndoLastEntryOperation={ops.onUndoLastEntryOperation}
        onItemContextMenu={(request) => {
          openContextMenu(request);
        }}
      />
      <ContextMenu
        open={Boolean(contextMenu)}
        onClose={closeContextMenu}
        anchorPosition={contextMenuAnchorPosition}
        marginThreshold={0}
        submenuDirection="left"
        items={contextMenuItems}
      />
      <FileDeletionFeedback
        pendingFileDeletion={pendingFileDeletion}
        pendingFileDeletionDescriptionKey={pendingFileDeletionDescriptionKey}
        isDeletingEntry={isDeletingEntry}
        deletionError={deletionError}
        onConfirm={confirmFileDeletion}
        onCancel={handleCancelFileDeletion}
        onDismissError={clearDeletionError}
      />
    </Box>
  );
}
