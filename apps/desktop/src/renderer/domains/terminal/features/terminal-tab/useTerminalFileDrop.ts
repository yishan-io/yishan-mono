import type { DragEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  FILETREE_DRAG_MIME,
  extractSourcePathsFromDataTransfer,
  hasExternalFileDragIntent,
  parseFileTreeDragEntries,
  resolveInternalFileTreeDragPaths,
} from "@renderer/domains/files";
import { getTerminal } from "../../runtime/terminals";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { escapePathsForShell } from "./pathEscape";

type UseTerminalFileDropResult = {
  /** True while a valid file drag is hovering over the terminal container. */
  isFileDragOver: boolean;
};

/**
 * Returns true when the drag payload contains an internal file-tree drag
 * (identified by the custom {@link FILETREE_DRAG_MIME} type).
 */
function hasFileTreeDragIntent(dataTransfer: DataTransfer): boolean {
  return dataTransfer.types.includes(FILETREE_DRAG_MIME);
}

/**
 * Extracts absolute file paths from an internal file-tree drag payload.
 * Returns an empty array when the payload is missing or malformed.
 */
async function extractDroppedPathsForDrop(dataTransfer: DataTransfer): Promise<string[]> {
  const fileTreePaths = await resolveInternalFileTreeDragPaths(dataTransfer);
  if (fileTreePaths.length > 0) {
    return fileTreePaths;
  }

  return extractSourcePathsFromDataTransfer(dataTransfer);
}

/**
 * Returns true when a drag event carries either an internal file-tree drag
 * or an external OS file drag that the terminal should accept.
 */
function isAcceptableFileDrag(event: globalThis.DragEvent): boolean {
  if (!event.dataTransfer) {
    return false;
  }

  if (hasFileTreeDragIntent(event.dataTransfer)) {
    return true;
  }

  // Fall back to the external-file heuristic used by the FileTree component.
  const reactishEvent = event as unknown as DragEvent<HTMLElement>;
  if (hasExternalFileDragIntent(reactishEvent)) {
    return true;
  }

  // Some environments strip custom MIME types during internal drags but still
  // preserve the absolute file path in text/plain. Accept those drags too.
  return extractDroppedPaths(event.dataTransfer).length > 0;
}

/**
 * Extracts file paths from a drop event, handling both internal file-tree
 * drags and external OS file drops.
 */
function extractDroppedPaths(dataTransfer: DataTransfer): string[] {
  // Internal file-tree drag takes priority — its paths are already absolute.
  const fileTreePaths = parseFileTreeDragEntries(dataTransfer).map((entry) => entry.path);
  if (fileTreePaths.length > 0) {
    return fileTreePaths;
  }

  // Fall back to external OS file extraction.
  return extractSourcePathsFromDataTransfer(dataTransfer);
}

/**
 * Attaches drag-and-drop event listeners to the xterm host element so that
 * dropping files — either from the internal file tree or from the OS — inserts
 * their shell-escaped paths at the current cursor position.
 *
 * Design decisions:
 * - Listens on the xterm `hostElement` of the terminal's screen rather than
 *   the React placeholder `containerRef`. The xterm host is an absolutely-
 *   positioned element rendered outside the React tree (in a fixed layer)
 *   that sits on top of the placeholder and actually receives pointer/drag
 *   events. The React placeholder box sits behind the host and never receives
 *   dragenter/dragover from the OS or file-tree drags.
 * - Uses native DOM listeners (not React synthetic events) because xterm
 *   already captures pointer/keyboard events on its own canvas and React
 *   synthetic drag events can interfere with xterm's internal handling.
 * - Prevents default on dragover/dragenter so the browser accepts the drop.
 * - Uses `terminal.paste()` which writes text into the terminal input buffer
 *   and triggers `onData`, which sends it to the PTY — consistent with how
 *   clipboard paste and Shift+Enter already work in TerminalView.
 * - Multiple files are space-separated, each independently escaped.
 */
export function useTerminalFileDrop(tabId: string): UseTerminalFileDropResult {
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const dragEnterCountRef = useRef(0);

  const handleDragOver = useCallback((event: globalThis.DragEvent) => {
    if (!isAcceptableFileDrag(event)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
  }, []);

  const handleDragEnter = useCallback((event: globalThis.DragEvent) => {
    if (!isAcceptableFileDrag(event)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    dragEnterCountRef.current += 1;
    if (dragEnterCountRef.current === 1) {
      setIsFileDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback((_event: globalThis.DragEvent) => {
    dragEnterCountRef.current = Math.max(0, dragEnterCountRef.current - 1);
    if (dragEnterCountRef.current === 0) {
      setIsFileDragOver(false);
    }
  }, []);

  const handleDrop = useCallback(
    async (event: globalThis.DragEvent) => {
      dragEnterCountRef.current = 0;
      setIsFileDragOver(false);

      const terminal = getTerminal(tabId)?.screen.xterm;
      const sessionId = terminalSessionStore.getState().sessions[tabId]?.daemonSessionId;
      const dt = event.dataTransfer;

      if (!terminal || !sessionId || !dt) {
        return;
      }

      if (!isAcceptableFileDrag(event)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const paths = await extractDroppedPathsForDrop(dt);
      if (paths.length === 0) {
        return;
      }

      const escapedText = escapePathsForShell(paths);
      terminal.paste(escapedText);
      terminal.focus();
    },
    [tabId],
  );

  useEffect(() => {
    // Attach listeners to the xterm hostElement of the terminal's screen.
    // The hostElement is an absolutely-positioned DOM node rendered outside
    // the React tree that overlays the placeholder — it is the element that
    // actually receives drag events from the OS and internal file-tree drags.
    const hostElement = getTerminal(tabId)?.screen.hostElement;
    if (!hostElement) {
      return;
    }

    hostElement.addEventListener("dragover", handleDragOver);
    hostElement.addEventListener("dragenter", handleDragEnter);
    hostElement.addEventListener("dragleave", handleDragLeave);
    hostElement.addEventListener("drop", handleDrop);

    return () => {
      hostElement.removeEventListener("dragover", handleDragOver);
      hostElement.removeEventListener("dragenter", handleDragEnter);
      hostElement.removeEventListener("dragleave", handleDragLeave);
      hostElement.removeEventListener("drop", handleDrop);
    };
  }, [tabId, handleDragOver, handleDragEnter, handleDragLeave, handleDrop]);

  return { isFileDragOver };
}
