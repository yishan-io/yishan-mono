import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

type TerminalFocusStoreState = {
  pendingTabIds: Record<string, true>;
  /** Records one new terminal tab that should receive focus after its view attaches. */
  requestFocus: (tabId: string) => void;
  /** Consumes one pending focus request for a mounted terminal view. */
  consumeFocus: (tabId: string) => boolean;
  /** Drops requests for terminal tabs that are no longer open. */
  retainOpenTabs: (openTabIds: ReadonlySet<string>) => void;
};

/** Stores transient focus intent between tab creation and terminal-view attachment. */
export const terminalFocusStore = create<TerminalFocusStoreState>()(
  immer((set, get) => ({
    pendingTabIds: {},
    requestFocus: (tabId) => {
      set((state) => {
        state.pendingTabIds[tabId] = true;
      });
    },
    consumeFocus: (tabId) => {
      if (!get().pendingTabIds[tabId]) {
        return false;
      }
      set((state) => {
        delete state.pendingTabIds[tabId];
      });
      return true;
    },
    retainOpenTabs: (openTabIds) => {
      set((state) => {
        for (const tabId of Object.keys(state.pendingTabIds)) {
          if (!openTabIds.has(tabId)) delete state.pendingTabIds[tabId];
        }
      });
    },
  })),
);
