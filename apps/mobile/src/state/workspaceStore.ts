import { create } from "zustand";

import type { StoredTabs } from "@/workspaces/workspaceStorage";

type WorkspaceStoreState = {
  /** The workspace shown; null until the start workspace is picked. */
  workspaceId: string | null;
  /** The start workspace was picked for the current computer. */
  hasStarted: boolean;
  isDrawerOpen: boolean;
  /** The phone's tabs of each workspace seen since connecting. */
  tabsByWorkspace: Record<string, StoredTabs>;
  showWorkspace: (workspaceId: string | null, isDrawerOpen: boolean) => void;
  setDrawerOpen: (isDrawerOpen: boolean) => void;
  setTabs: (workspaceId: string, tabs: StoredTabs) => void;
  reset: () => void;
};

const INITIAL = { workspaceId: null, hasStarted: false, isDrawerOpen: false, tabsByWorkspace: {} };

/** The workspace and tab shown on the phone (client state). */
export const useWorkspaceStore = create<WorkspaceStoreState>((set) => ({
  ...INITIAL,
  showWorkspace: (workspaceId, isDrawerOpen) => set({ workspaceId, isDrawerOpen, hasStarted: true }),
  setDrawerOpen: (isDrawerOpen) => set({ isDrawerOpen }),
  setTabs: (workspaceId, tabs) =>
    set((state) => ({ tabsByWorkspace: { ...state.tabsByWorkspace, [workspaceId]: tabs } })),
  reset: () => set(INITIAL),
}));
