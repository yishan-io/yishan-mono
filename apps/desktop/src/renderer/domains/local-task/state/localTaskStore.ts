import { create } from "zustand";
import type { LocalTaskStoreState } from "./localTaskStoreState";

export type { LocalTaskStoreState } from "./localTaskStoreState";

/** Stores Local Task client state: search text and the highlighted workspace task. */
export const localTaskStore = create<LocalTaskStoreState>()((set) => ({
  hubSearchQuery: "",
  selectedWorkspaceTaskId: null,
  setHubSearchQuery: (hubSearchQuery) => set({ hubSearchQuery }),
  selectWorkspaceTask: (selectedWorkspaceTaskId) => set({ selectedWorkspaceTaskId }),
}));
