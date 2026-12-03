import { useHotkey } from "@tanstack/react-hotkeys";
import { useEffect } from "react";
import { appHotkeys } from "../../../../../shortcuts/appHotkeys";
import { fileTreeStore } from "../../../state/fileTreeStore";

type UseSignalHandlersInput = {
  selectedPath: string;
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
 * a request on the store.
 */
export function useSignalHandlers({
  selectedPath,
  canUndoLastEntryOperation,
  handleRequestFileDeletion,
  onUndoLastEntryOperation,
}: UseSignalHandlersInput) {
  const request = fileTreeStore((state) => state.request);
  const outsideTree = { enabled: () => !isFocusInFileTree(), ignoreInputs: true };
  useHotkey(
    appHotkeys["file.delete"],
    () => {
      if (selectedPath) {
        handleRequestFileDeletion(selectedPath);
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

  useEffect(() => {
    if (request?.kind !== "delete" && request?.kind !== "undo") return;
    fileTreeStore.getState().clearRequest();
    if (request.kind === "delete" && selectedPath) handleRequestFileDeletion(selectedPath);
    if (request.kind === "undo" && canUndoLastEntryOperation) void onUndoLastEntryOperation?.();
  }, [request, selectedPath, handleRequestFileDeletion, canUndoLastEntryOperation, onUndoLastEntryOperation]);
}
