import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/**
 * Local Task client state. Daemon data (tasks, lists, filters, catalogs)
 * lives in the query cache; see queries/localTaskQueries.ts.
 */
type LocalTaskStoreState = {
  /** Task Hub search text; memory-only, never saved. */
  hubSearchQuery: string;
  /** The workspace-linked task highlighted in the workspace task list. */
  selectedWorkspaceTaskId: string | null;
  setHubSearchQuery: (query: string) => void;
  selectWorkspaceTask: (taskId: string) => void;
};

/** Stores Local Task client state: search text and the highlighted workspace task. */
export const localTaskStore = create<LocalTaskStoreState>()(
  immer((set) => ({
    hubSearchQuery: "",
    selectedWorkspaceTaskId: null,
    setHubSearchQuery: (hubSearchQuery) => {
      set((state) => {
        state.hubSearchQuery = hubSearchQuery;
      });
    },
    selectWorkspaceTask: (selectedWorkspaceTaskId) => {
      set((state) => {
        state.selectedWorkspaceTaskId = selectedWorkspaceTaskId;
      });
    },
  })),
);
