import { useHotkey } from "@tanstack/react-hotkeys";
import { useEffect, useState } from "react";
import { appHotkeys } from "../../../../../shortcuts/appHotkeys";

type UseFileTreeSignalHandlersInput = {
  selectedEntryPath: string;
  deleteSelectionRequestId: number;
  undoRequestId: number;
  canUndoLastEntryOperation?: boolean;
  handleRequestFileDeletion: (path: string) => void;
  onUndoLastEntryOperation?: () => void | Promise<void>;
};

/** True while focus is in the file tree, whose own key handler deletes and undoes there. */
function isFocusInFileTree(): boolean {
  const focused = document.activeElement;
  return focused instanceof Element && Boolean(focused.closest('[data-testid="repo-file-tree-area"]'));
}

/**
 * Deletes the selected entry and undoes the last file operation when asked from outside the tree:
 * by the shortcuts while focus is elsewhere (text fields keep the keys), or by the app menu through
 * a request ID that increases with each request, so re-renders do not repeat it.
 */
export function useFileTreeSignalHandlers({
  selectedEntryPath,
  deleteSelectionRequestId,
  undoRequestId,
  canUndoLastEntryOperation,
  handleRequestFileDeletion,
  onUndoLastEntryOperation,
}: UseFileTreeSignalHandlersInput) {
  const outsideTree = { enabled: () => !isFocusInFileTree(), ignoreInputs: true };
  useHotkey(
    appHotkeys["file.delete"],
    () => {
      if (selectedEntryPath) {
        handleRequestFileDeletion(selectedEntryPath);
      }
    },
    outsideTree,
  );
  useHotkey(
    appHotkeys["file.undo"],
    () => {
      if (canUndoLastEntryOperation) {
        void onUndoLastEntryOperation?.();
      }
    },
    outsideTree,
  );

  const [lastHandledDeleteSelectionRequestId, setLastHandledDeleteSelectionRequestId] = useState(0);
  const [lastHandledUndoRequestId, setLastHandledUndoRequestId] = useState(0);

  useEffect(() => {
    if (deleteSelectionRequestId <= lastHandledDeleteSelectionRequestId) {
      return;
    }

    setLastHandledDeleteSelectionRequestId(deleteSelectionRequestId);
    if (!selectedEntryPath) {
      return;
    }

    handleRequestFileDeletion(selectedEntryPath);
  }, [deleteSelectionRequestId, handleRequestFileDeletion, lastHandledDeleteSelectionRequestId, selectedEntryPath]);

  useEffect(() => {
    if (undoRequestId <= lastHandledUndoRequestId) {
      return;
    }

    setLastHandledUndoRequestId(undoRequestId);
    if (!canUndoLastEntryOperation) {
      return;
    }

    void onUndoLastEntryOperation?.();
  }, [canUndoLastEntryOperation, lastHandledUndoRequestId, onUndoLastEntryOperation, undoRequestId]);
}
