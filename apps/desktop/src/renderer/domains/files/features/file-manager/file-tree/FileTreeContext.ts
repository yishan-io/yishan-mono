import { createContext, useContext } from "react";
import type { FileTreeContextMenuRequest, FileTreeGitChangeKind } from "./types";
import type { useDragDrop } from "./useDragDrop";
import type { useEditing } from "./useEditing";
import type { useTreeSelection } from "./useTreeSelection";

/** What the rows of one file tree share. */
export type FileTreeContextValue = {
  editing: ReturnType<typeof useEditing>;
  selection: ReturnType<typeof useTreeSelection>;
  dragDrop: ReturnType<typeof useDragDrop>;
  expandedPaths: Set<string>;
  ignoredPaths: Set<string>;
  /** Directories whose entries are being loaded. */
  loadingPaths: Set<string>;
  gitChangesByPath: Record<string, FileTreeGitChangeKind>;
  /** Directories with a git change somewhere below them. */
  changedDirectories: Set<string>;
  isDraggable: boolean;
  canRename: boolean;
  expand: (path: string) => void;
  toggle: (path: string) => void;
  openFile: (path: string) => void;
  openMenu: (request: FileTreeContextMenuRequest) => void;
  startCreate: (basePath: string, isDirectory: boolean) => void;
};

export const FileTreeContext = createContext<FileTreeContextValue | null>(null);

/** Reads the tree a row is in. */
export function useFileTreeContext(): FileTreeContextValue {
  const value = useContext(FileTreeContext);
  if (!value) throw new Error("File tree rows must be rendered inside a FileTree");
  return value;
}
