import { daemonClient } from "@renderer/transport/daemon";
import { useCallback, useRef } from "react";
import { applyEntryDeleted, applyEntryRenamed } from "../../../fileSessionFlows";

type FileTreeUndoAction =
  | { kind: "create-file"; path: string }
  | { kind: "create-folder"; path: string }
  | { kind: "rename"; fromPath: string; toPath: string }
  | { kind: "move"; entries: { fromPath: string; toPath: string }[] }
  | { kind: "delete-file"; path: string; content: string };

export type { FileTreeUndoAction };

const alwaysCurrent = () => true;

type UseUndoInput = {
  isCurrentListing?: () => boolean;
  selectedWorkspaceWorktreePath: string | undefined;
  selectedWorkspaceId: string | undefined;
  loadAllRepoFiles: () => Promise<string[]>;
  setFileOperationError: (error: string | null) => void;
  getFileOperationErrorMessage: (error: unknown) => string;
  undoStack: FileTreeUndoAction[];
  setUndoStack: React.Dispatch<React.SetStateAction<FileTreeUndoAction[]>>;
};

export function useUndo({
  isCurrentListing = alwaysCurrent,
  selectedWorkspaceWorktreePath,
  selectedWorkspaceId,
  loadAllRepoFiles,
  setFileOperationError,
  getFileOperationErrorMessage,
  undoStack,
  setUndoStack,
}: UseUndoInput) {
  const isApplyingUndoRef = useRef(false);

  const pushUndoAction = useCallback(
    (action: FileTreeUndoAction) => {
      if (!isCurrentListing() || isApplyingUndoRef.current) {
        return;
      }

      setUndoStack((currentStack) => [action, ...currentStack].slice(0, 30));
    },
    [isCurrentListing, setUndoStack],
  );

  const handleUndoLastFileTreeOperation = useCallback(async () => {
    if (!isCurrentListing() || isApplyingUndoRef.current) {
      return;
    }

    const latestUndoAction = undoStack[0];
    if (!latestUndoAction || !selectedWorkspaceWorktreePath) {
      return;
    }

    try {
      isApplyingUndoRef.current = true;
      setFileOperationError(null);

      switch (latestUndoAction.kind) {
        case "create-file": {
          await daemonClient.call("file.delete", {
            workspaceId: selectedWorkspaceId ?? "",
            path: latestUndoAction.path,
            recursive: true,
          });
          if (!isCurrentListing()) return;

          applyEntryDeleted(selectedWorkspaceId ?? "", latestUndoAction.path, false);
          break;
        }
        case "create-folder": {
          await daemonClient.call("file.delete", {
            workspaceId: selectedWorkspaceId ?? "",
            path: latestUndoAction.path,
            recursive: true,
          });
          if (!isCurrentListing()) return;

          applyEntryDeleted(selectedWorkspaceId ?? "", latestUndoAction.path, true);
          break;
        }
        case "rename": {
          await daemonClient.call("file.move", {
            workspaceId: selectedWorkspaceId ?? "",
            fromPath: latestUndoAction.toPath,
            toPath: latestUndoAction.fromPath,
          });
          if (!isCurrentListing()) return;
          applyEntryRenamed(selectedWorkspaceId ?? "", latestUndoAction.toPath, latestUndoAction.fromPath);
          break;
        }
        case "move": {
          const reverseEntries = [...latestUndoAction.entries].sort(
            (leftEntry, rightEntry) => rightEntry.toPath.length - leftEntry.toPath.length,
          );

          for (const reverseEntry of reverseEntries) {
            await daemonClient.call("file.move", {
              workspaceId: selectedWorkspaceId ?? "",
              fromPath: reverseEntry.toPath,
              toPath: reverseEntry.fromPath,
            });
            if (!isCurrentListing()) return;
          }
          break;
        }
        case "delete-file": {
          await daemonClient.call("file.write", {
            workspaceId: selectedWorkspaceId ?? "",
            path: latestUndoAction.path,
            content: latestUndoAction.content,
            isNew: true,
          });
          if (!isCurrentListing()) return;
          break;
        }
        default: {
          const exhaustiveCheck: never = latestUndoAction;
          return exhaustiveCheck;
        }
      }

      await loadAllRepoFiles();
      if (!isCurrentListing()) return;
      setUndoStack((currentStack) => currentStack.slice(1));
    } catch (error) {
      if (!isCurrentListing()) return;
      setFileOperationError(getFileOperationErrorMessage(error));
      console.error("Failed to undo file tree operation", error);
    } finally {
      isApplyingUndoRef.current = false;
    }
  }, [
    isCurrentListing,
    loadAllRepoFiles,
    selectedWorkspaceId,
    selectedWorkspaceWorktreePath,
    setFileOperationError,
    setUndoStack,
    undoStack,
    getFileOperationErrorMessage,
  ]);

  return {
    pushUndoAction,
    handleUndoLastFileTreeOperation,
    isApplyingUndoRef,
  };
}
