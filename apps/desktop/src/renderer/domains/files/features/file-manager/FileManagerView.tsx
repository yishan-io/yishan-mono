import { Box } from "@mui/material";
import { FileTreeToolbar } from "./FileTreeToolbar";
import { FileTree } from "./file-tree";
import type { FileTreeContextMenuRequest } from "./file-tree/types";

import { useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { useCallback, useEffect, useState } from "react";
import { fileTreeStore } from "../../state/fileTreeStore";
import { DeleteEntriesDialog } from "./DeleteEntriesDialog";
import { FileMenu } from "./FileMenu";
import { FileOperationStatus } from "./FileOperationStatus";
import { useFileOperations } from "./operations/useFileOperations";
import { useGitChanges } from "./operations/useGitChanges";
import { useSignalHandlers } from "./operations/useSignalHandlers";
import { useReveal } from "./useReveal";

/** Renders file tree + quick-open and delegates file operations to useFileOperations. */
export function FileManagerView() {
  const ops = useFileOperations();
  const selectedWorkspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const selectedWorkspace = useWorkspace(selectedWorkspaceId);
  const selectedWorkspaceWorktreePath = selectedWorkspace?.localPath ?? "";
  const isSelectedWorkspaceActive = selectedWorkspace?.state === undefined || selectedWorkspace.state === "active";
  const gitStatusVersion = fileTreeStore((state) =>
    selectedWorkspaceWorktreePath ? (state.gitStatusVersionByWorktreePath[selectedWorkspaceWorktreePath] ?? 0) : 0,
  );
  const [createEntryRequest, setCreateEntryRequest] = useState<{
    kind: "file" | "folder";
    basePath: string;
    requestId: number;
  } | null>(null);
  const [deletingPaths, setDeletingPaths] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<FileTreeContextMenuRequest | null>(null);

  const selectedEntryPath = fileTreeStore((state) => state.selectedEntryPath);
  const selectedEntryIsDirectory = selectedEntryPath ? ops.repoFiles.some((p) => p === `${selectedEntryPath}/`) : false;
  const createEntryBasePath = selectedEntryPath
    ? selectedEntryIsDirectory
      ? selectedEntryPath
      : selectedEntryPath.split("/").slice(0, -1).join("/")
    : "";
  const deleteSelectionRequestId = fileTreeStore((state) => state.deleteSelectionRequestId);
  const undoRequestId = fileTreeStore((state) => state.undoRequestId);
  const expandedItemsByWorkspaceId = fileTreeStore((state) => state.expandedFileTreeItemsByWorkspaceId);
  useReveal({ selectedWorkspaceId, revealFileInTree: ops.revealFileInTree });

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

  const gitChangesByPath = useGitChanges({
    selectedWorkspaceId,
    selectedWorkspaceWorktreePath,
    isWorkspaceActive: isSelectedWorkspaceActive,
    gitStatusVersion,
  });

  useEffect(() => {
    if (!ops.selectionRequest?.path) {
      return;
    }

    fileTreeStore.getState().setSelectedEntryPath(ops.selectionRequest.path);
  }, [ops.selectionRequest]);

  const requestFileDeletion = useCallback(async (path: string) => {
    if (path) setDeletingPaths([path]);
  }, []);

  useSignalHandlers({
    selectedEntryPath,
    deleteSelectionRequestId,
    undoRequestId,
    canUndoLastEntryOperation: ops.canUndo,
    handleRequestFileDeletion: requestFileDeletion,
    onUndoLastEntryOperation: ops.onUndo,
  });

  return (
    <Box
      sx={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <FileOperationStatus runningMode={ops.runningMode} error={ops.error} onDismissError={ops.dismissError} />
      <FileTreeToolbar
        onCreate={(kind) =>
          setCreateEntryRequest((previous) => ({
            kind,
            basePath: createEntryBasePath,
            requestId: (previous?.requestId ?? 0) + 1,
          }))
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
        selectionRequest={ops.selectionRequest}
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
        canUndoLastEntryOperation={ops.canUndo}
        onUndoLastEntryOperation={ops.onUndo}
        onItemContextMenu={setContextMenu}
      />
      <FileMenu request={contextMenu} ops={ops} onDelete={setDeletingPaths} onClose={() => setContextMenu(null)} />
      <DeleteEntriesDialog
        paths={deletingPaths}
        hasDirectory={deletingPaths.some((path) => ops.repoFiles.includes(`${path}/`))}
        onConfirm={() => {
          // Closes at once: a slow refresh must not keep the dialog open.
          setDeletingPaths([]);
          void ops.onDeleteEntries(deletingPaths);
        }}
        onCancel={() => setDeletingPaths([])}
      />
    </Box>
  );
}
