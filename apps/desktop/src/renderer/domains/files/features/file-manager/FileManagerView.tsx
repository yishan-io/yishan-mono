import { Box } from "@mui/material";
import { useContextMenuState } from "@renderer/hooks/useContextMenuState";
import { FileTreeToolbar } from "./FileTreeToolbar";
import { FileTree } from "./file-tree";
import type { FileTreeContextMenuRequest } from "./file-tree/types";

import { useWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { FileOperationStatus } from "@renderer/ui/file/FileOperationStatus";
import { useCallback, useEffect } from "react";
import { fileTreeStore } from "../../state/fileTreeStore";
import { FileDeletionFeedback } from "./FileDeletionFeedback";
import { FileMenu } from "./FileMenu";
import { useFileTreeCreateEntryRequest } from "./operations/useFileTreeCreateEntryRequest";
import { useFileTreeGitChanges } from "./operations/useFileTreeGitChanges";
import { useFileTreeOperations } from "./operations/useFileTreeOperations";
import { useFileTreeSignalHandlers } from "./operations/useFileTreeSignalHandlers";
import { useFileDeletionConfirmation } from "./useFileDeletionConfirmation";
import { useFileTreeReveal } from "./useFileTreeReveal";

/** Renders file tree + quick-open and delegates file operations to useFileTreeOperations. */
export function FileManagerView() {
  const ops = useFileTreeOperations();
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const selectedWorkspace = useWorkspace(selectedWorkspaceId);
  const selectedWorkspaceWorktreePath = selectedWorkspace?.localPath ?? "";
  const isSelectedWorkspaceActive = selectedWorkspace?.state === undefined || selectedWorkspace.state === "active";
  const gitStatusVersion = fileTreeStore((state) =>
    selectedWorkspaceWorktreePath ? (state.gitStatusVersionByWorktreePath[selectedWorkspaceWorktreePath] ?? 0) : 0,
  );
  const { createEntryRequest, requestCreateFile, requestCreateFolder } = useFileTreeCreateEntryRequest();
  const {
    menu: contextMenu,
    openMenu: openContextMenu,
    closeMenu: closeContextMenu,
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

  return (
    <Box
      sx={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <FileOperationStatus operationState={ops.fileOperationState} operationError={ops.fileOperationError} />
      <FileTreeToolbar
        onCreate={(kind) =>
          kind === "file" ? requestCreateFile(createEntryBasePath) : requestCreateFolder(createEntryBasePath)
        }
        onRefresh={() => void ops.onRefresh()}
        onOpenInApp={(appId) => void ops.onOpenInExternalApp({ appId })}
        onOpenInFileManager={() => void ops.onOpenInFileManager(selectedEntryPath || "")}
      />
      <FileTree
        files={ops.repoFiles}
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
        onItemContextMenu={openContextMenu}
      />
      <FileMenu
        request={contextMenu}
        ops={ops}
        onDelete={(paths) =>
          paths.length > 1 ? handleRequestMultiFileDeletion(paths) : handleRequestFileDeletion(paths[0] ?? "")
        }
        onClose={closeContextMenu}
      />
      <FileDeletionFeedback
        pendingFileDeletion={pendingFileDeletion}
        pendingFileDeletionDescriptionKey={pendingFileDeletionDescriptionKey}
        isDeletingEntry={isDeletingEntry}
        deletionError={deletionError}
        onConfirm={() => void handleConfirmFileDeletion()}
        onCancel={handleCancelFileDeletion}
        onDismissError={clearDeletionError}
      />
    </Box>
  );
}
