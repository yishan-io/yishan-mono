import { create } from "zustand";
import type { WorkspaceStoreState } from "./workspaceStoreTypes";

export type { WorkspaceStoreState } from "./workspaceStoreTypes";

export const workspaceStore = create<WorkspaceStoreState>()((set) => ({
  orderedWorkspaceIds: [],
  setOrderedWorkspaceIds: (orderedWorkspaceIds) => set({ orderedWorkspaceIds }),
}));
