import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { LocalTaskStoreState } from "./localTaskStoreState";

export type { LocalTaskStoreState } from "./localTaskStoreState";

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
