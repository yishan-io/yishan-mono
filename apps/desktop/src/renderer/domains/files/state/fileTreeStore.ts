import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/** Something the file tree is asked to do from outside it; the tree takes it when it is shown. */
export type FileTreeRequest = { kind: "delete" | "undo" } | { kind: "reveal"; path: string };

export type FileTreeState = {
  selectedPath: string;
  /** Expanded directories, by workspace id. */
  expandedPaths: Record<string, string[]>;
  request: FileTreeRequest | null;
  select: (path: string) => void;
  setExpandedPaths: (workspaceId: string, paths: string[]) => void;
  ask: (request: FileTreeRequest) => void;
  clearRequest: () => void;
};

/** What the file tree shows: its selection, its open directories, and a request it has not answered yet. */
export const fileTreeStore = create<FileTreeState>()(
  immer((set) => ({
    selectedPath: "",
    expandedPaths: {},
    request: null,
    select: (selectedPath) => set({ selectedPath }),
    setExpandedPaths: (workspaceId, paths) =>
      set((state) => {
        state.expandedPaths[workspaceId] = paths;
      }),
    ask: (request) => set({ request }),
    clearRequest: () => set({ request: null }),
  })),
);
