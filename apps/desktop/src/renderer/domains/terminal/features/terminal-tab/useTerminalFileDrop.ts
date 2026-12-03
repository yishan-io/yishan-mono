import type { DragEvent } from "react";
import { useRef, useState } from "react";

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
function isAcceptableFileDrag(event: DragEvent<HTMLElement>): boolean {
  if (hasFileTreeDragIntent(event.dataTransfer)) {
    return true;
  }

  // Fall back to the external-file heuristic used by the FileTree component.
  if (hasExternalFileDragIntent(event)) {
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
 * Dropping files, from the file tree or the OS, pastes their escaped paths into the terminal.
 * Returns the handlers for the element around the terminal.
 */
export function useTerminalFileDrop(tabId: string) {
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  // Entering a child comes before leaving its parent, so the drag is over while more were entered than left.
  const enteredCountRef = useRef(0);

  const accept = (event: DragEvent<HTMLElement>): boolean => {
    if (!isAcceptableFileDrag(event)) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  const dropHandlers = {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (accept(event)) event.dataTransfer.dropEffect = "copy";
    },
    onDragEnter: (event: DragEvent<HTMLElement>) => {
      if (!accept(event)) return;
      enteredCountRef.current += 1;
      setIsFileDragOver(true);
    },
    onDragLeave: () => {
      enteredCountRef.current = Math.max(0, enteredCountRef.current - 1);
      if (enteredCountRef.current === 0) setIsFileDragOver(false);
    },
    onDrop: async (event: DragEvent<HTMLElement>) => {
      enteredCountRef.current = 0;
      setIsFileDragOver(false);
      const xterm = getTerminal(tabId)?.screen.xterm;
      if (!xterm || !terminalSessionStore.getState().sessions[tabId]?.daemonSessionId || !accept(event)) return;

      const paths = await extractDroppedPathsForDrop(event.dataTransfer);
      if (paths.length === 0) return;
      xterm.paste(escapePathsForShell(paths));
      xterm.focus();
    },
  };

  return { isFileDragOver, dropHandlers };
}
