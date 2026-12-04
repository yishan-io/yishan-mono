import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";

const UNDO_LIMIT = 30;

/** Takes back one write. */
export type UndoStep = () => Promise<void>;
export type OperationMode = "copy" | "move" | "import";
export type FileTreeSelectionRequest = { path: string; requestId: number; focus?: boolean };

export type OperationResult = {
  /** One for each write that can be taken back. */
  undoSteps: UndoStep[];
  /** The path to select once the tree shows it. */
  selectPath?: string;
};

type Operation = {
  /** Shown as progress while running. */
  mode?: OperationMode;
  /** Does the writes and records what came of them. */
  write: (result: OperationResult) => Promise<void>;
  /** Runs once the tree shows the result. */
  onDone?: () => void;
};

/**
 * Runs the file tree's operations: shows progress and failures, refreshes the
 * tree, selects the result and records undo. Results for a listing that is no
 * longer shown (another workspace was selected) are dropped.
 */
export function useOperationRunner(isCurrentListing: () => boolean, refresh: () => Promise<void>) {
  const [runningMode, setRunningMode] = useState<OperationMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<UndoStep[][]>([]);
  const [selectionRequest, setSelectionRequest] = useState<FileTreeSelectionRequest | null>(null);
  const isUndoingRef = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another listing starts afresh
  useEffect(() => {
    setRunningMode(null);
    setError(null);
    setUndoStack([]);
    setSelectionRequest(null);
    isUndoingRef.current = false;
  }, [isCurrentListing]);

  const select = useCallback(
    (path: string, focus: boolean) => {
      if (!path || !isCurrentListing()) return;
      setSelectionRequest((previous) => ({ path, focus, requestId: (previous?.requestId ?? 0) + 1 }));
    },
    [isCurrentListing],
  );

  /** Runs an action that leaves the tree as it is, showing its failure. */
  const attempt = useCallback(
    async (action: () => Promise<void>) => {
      if (!isCurrentListing()) return;
      setError(null);
      try {
        await action();
      } catch (cause) {
        console.error("File operation failed", cause);
        if (isCurrentListing()) setError(getErrorMessage(cause));
      }
    },
    [isCurrentListing],
  );

  const run = useCallback(
    async ({ mode, write, onDone }: Operation) => {
      if (!isCurrentListing()) return;
      const result: OperationResult = { undoSteps: [] };
      let isDone = false;
      if (mode) setRunningMode(mode);
      await attempt(async () => {
        await write(result);
        isDone = true;
      });
      if (!isCurrentListing()) return;
      if (mode) setRunningMode(null);
      const { undoSteps, selectPath } = result;
      // A failed operation may have written part of its work.
      if (undoSteps.length > 0) setUndoStack((stack) => [undoSteps, ...stack].slice(0, UNDO_LIMIT));
      // The listing reports its own failure.
      await refresh().catch(() => undefined);
      if (!isDone || !isCurrentListing()) return;
      if (selectPath) select(selectPath, true);
      onDone?.();
    },
    [attempt, isCurrentListing, refresh, select],
  );

  const undo = useCallback(async () => {
    const latest = undoStack[0];
    if (!latest || isUndoingRef.current) return;
    isUndoingRef.current = true;
    await run({
      write: async () => {
        for (let step = latest.at(-1); step; step = latest.at(-1)) {
          await step();
          latest.pop();
        }
      },
      onDone: () => setUndoStack((stack) => stack.filter((entry) => entry !== latest)),
    });
    if (isCurrentListing()) isUndoingRef.current = false;
  }, [isCurrentListing, run, undoStack]);

  return {
    runningMode,
    error,
    dismissError: () => setError(null),
    selectionRequest,
    canUndo: undoStack.length > 0,
    attempt,
    run,
    select,
    undo,
  };
}
