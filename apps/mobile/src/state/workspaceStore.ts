import { create } from "zustand";

import type { StoredTabs } from "@/workspaces/workspaceStorage";

/** A sheet over the workspace: its changes, or its branch and pull request. */
export type WorkspaceSheet = "changes" | "branch";

type WorkspaceStoreState = {
  /** The workspace shown; null until the start workspace is picked. */
  workspaceId: string | null;
  /** The start workspace was picked for the current computer. */
  hasStarted: boolean;
  isDrawerOpen: boolean;
  /** The sheet shown over the workspace, if any. */
  sheet: WorkspaceSheet | null;
  /** The new-workspace screen is shown. */
  isNewWorkspaceOpen: boolean;
  /** The phone's tabs of each workspace seen since connecting. */
  tabsByWorkspace: Record<string, StoredTabs>;
  showWorkspace: (workspaceId: string | null, isDrawerOpen: boolean) => void;
  setDrawerOpen: (isDrawerOpen: boolean) => void;
  setSheet: (sheet: WorkspaceSheet | null) => void;
  setNewWorkspaceOpen: (isOpen: boolean) => void;
  setTabs: (workspaceId: string, tabs: StoredTabs) => void;
  reset: () => void;
};

const INITIAL = {
  workspaceId: null,
  hasStarted: false,
  isDrawerOpen: false,
  sheet: null,
  isNewWorkspaceOpen: false,
  tabsByWorkspace: {},
};

/** The workspace and tab shown on the phone (client state). */
export const useWorkspaceStore = create<WorkspaceStoreState>((set) => ({
  ...INITIAL,
  showWorkspace: (workspaceId, isDrawerOpen) => set({ workspaceId, isDrawerOpen, sheet: null, hasStarted: true }),
  setDrawerOpen: (isDrawerOpen) => set({ isDrawerOpen }),
  setSheet: (sheet) => set({ sheet }),
  setNewWorkspaceOpen: (isNewWorkspaceOpen) => set({ isNewWorkspaceOpen }),
  setTabs: (workspaceId, tabs) =>
    set((state) => ({ tabsByWorkspace: { ...state.tabsByWorkspace, [workspaceId]: tabs } })),
  reset: () => set(INITIAL),
}));
