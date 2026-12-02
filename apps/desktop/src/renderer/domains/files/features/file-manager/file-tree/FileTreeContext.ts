import { createContext, useContext } from "react";
import type { FileTreeContextMenuRequest, FileTreeGitChangeKind } from "./types";
import type { useFileTreeDragDrop } from "./useFileTreeDragDrop";
import type { useFileTreeEditing } from "./useFileTreeEditing";
import type { useFileTreeSelection } from "./useFileTreeSelection";

/** What the rows of one file tree share. */
export type FileTreeContextValue = {
  editing: ReturnType<typeof useFileTreeEditing>;
  selection: ReturnType<typeof useFileTreeSelection>;
  dragDrop: ReturnType<typeof useFileTreeDragDrop>;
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
