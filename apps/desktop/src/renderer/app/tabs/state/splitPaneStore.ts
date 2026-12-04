import { generateId } from "@shared/ids/generateId";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  type PaneLayout,
  type PaneLeaf,
  type SplitDirection,
  type SplitPaneNode,
  activatePane,
  addTabToPane,
  collectLeaves,
  createLeaf,
  findLeaf,
  findLeafByTabId,
  moveTabToPane,
  openBeside,
  removeTabFromPane,
  reorderTabInPane,
  selectTabInPane,
  setSplitRatio,
  splitPaneWithTab,
} from "./split-pane";

const ROOT_PANE_ID = "root-pane";

/** Creates a new unique pane id (desktop8 Phase 30: allocation moved from Model to State). */
export function createPaneId(): string {
  return `pane-${generateId()}`;
}

function createEmptyLayout(): PaneLayout {
  return { root: createLeaf(ROOT_PANE_ID, [], ""), activePaneId: ROOT_PANE_ID };
}

export type SplitPaneState = {
  /** Layouts keyed by workspace id. Each workspace keeps its own layout tree. */
  layoutByWorkspaceId: Record<string, PaneLayout>;

  // Queries (workspace-scoped)
  getLayout: (workspaceId: string) => PaneLayout;
  getActivePane: (workspaceId: string) => PaneLeaf | null;
  getPane: (workspaceId: string, paneId: string) => PaneLeaf | null;
  getPaneForTab: (workspaceId: string, tabId: string) => PaneLeaf | null;
  getAllPanes: (workspaceId: string) => PaneLeaf[];

  // Mutations (workspace-scoped)
  setActivePane: (workspaceId: string, paneId: string) => void;
  selectTab: (workspaceId: string, paneId: string, tabId: string) => void;
  placeTab: (workspaceId: string, tabId: string, paneId?: string) => void;
  unplaceTab: (workspaceId: string, tabId: string) => void;
  openBeside: (
    workspaceId: string,
    input: {
      tabId: string;
      targetPaneId: string;
      direction: SplitDirection;
      placement: "first" | "second";
    },
  ) => void;
  splitPane: (
    workspaceId: string,
    input: {
      tabId: string;
      targetPaneId: string;
      direction: SplitDirection;
      placement: "first" | "second";
    },
  ) => void;
  moveTab: (workspaceId: string, tabId: string, targetPaneId: string) => void;
  reorderTab: (
    workspaceId: string,
    paneId: string,
    draggedTabId: string,
    targetTabId: string,
    position: "before" | "after",
  ) => void;
  updateSplitRatio: (workspaceId: string, branchId: string, ratio: number) => void;
};

/** Returns the layout for a workspace, creating one if it doesn't exist yet. */
function ensureLayout(layouts: Record<string, PaneLayout>, workspaceId: string): PaneLayout {
  if (!layouts[workspaceId]) {
    layouts[workspaceId] = createEmptyLayout();
  }
  return layouts[workspaceId];
}

/** Stores per-workspace split-pane layout trees for the editor area. */
export const splitPaneStore = create<SplitPaneState>()(
  immer((set, get) => ({
    layoutByWorkspaceId: {},

    getLayout: (workspaceId) => {
      return get().layoutByWorkspaceId[workspaceId] ?? createEmptyLayout();
    },

    getActivePane: (workspaceId) => {
      const layout = get().layoutByWorkspaceId[workspaceId];
      if (!layout) return null;
      return findLeaf(layout.root, layout.activePaneId);
    },

    getPane: (workspaceId, paneId) => {
      const layout = get().layoutByWorkspaceId[workspaceId];
      if (!layout) return null;
      return findLeaf(layout.root, paneId);
    },

    getPaneForTab: (workspaceId, tabId) => {
      const layout = get().layoutByWorkspaceId[workspaceId];
      if (!layout) return null;
      return findLeafByTabId(layout.root, tabId);
    },

    getAllPanes: (workspaceId) => {
      const layout = get().layoutByWorkspaceId[workspaceId];
      if (!layout) return [];
      return collectLeaves(layout.root);
    },

    setActivePane: (workspaceId, paneId) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = activatePane(layout, paneId);
        if (next) {
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    selectTab: (workspaceId, paneId, tabId) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = selectTabInPane(layout, paneId, tabId);
        if (next) {
          layout.root = next.root;
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    placeTab: (workspaceId, tabId, paneId) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = addTabToPane(layout, tabId, paneId);
        if (next) {
          layout.root = next.root;
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    unplaceTab: (workspaceId, tabId) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = removeTabFromPane(layout, tabId);
        if (next) {
          layout.root = next.root;
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    openBeside: (workspaceId, input) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = openBeside(layout, {
          ...input,
          newPaneId: createPaneId(),
          newBranchId: createPaneId(),
        });
        if (next) {
          layout.root = next.root;
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    splitPane: (workspaceId, input) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = splitPaneWithTab(layout, {
          ...input,
          newPaneId: createPaneId(),
          newBranchId: createPaneId(),
        });
        if (next) {
          layout.root = next.root;
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    moveTab: (workspaceId, tabId, targetPaneId) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = moveTabToPane(layout, { tabId, targetPaneId });
        if (next) {
          layout.root = next.root;
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    reorderTab: (workspaceId, paneId, draggedTabId, targetTabId, position) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = reorderTabInPane(layout, paneId, draggedTabId, targetTabId, position);
        if (next) {
          layout.root = next.root;
          layout.activePaneId = next.activePaneId;
        }
      });
    },

    updateSplitRatio: (workspaceId, branchId, ratio) => {
      set((state) => {
        const layout = ensureLayout(state.layoutByWorkspaceId, workspaceId);
        const next = setSplitRatio(layout, branchId, ratio);
        if (next) {
          layout.root = next.root;
        }
      });
    },
  })),
);
