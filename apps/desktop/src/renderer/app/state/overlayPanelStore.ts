import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

/** Which overlay panel (if any) is shown in place of the main pane. */
export type OverlayPanel = "overview" | "tasks" | "scheduledJob";

export type OverlayPanelState = {
  overlayPanel: OverlayPanel | null;
  setOverlayPanel: (panel: OverlayPanel | null) => void;
  closeOverlayPanel: () => void;
  /** Opens the task hub in place of any workspace, or closes it when it is open. */
  toggleTaskHub: () => void;
};

export const overlayPanelStore = create<OverlayPanelState>()(
  immer((set, get) => ({
    overlayPanel: null,
    setOverlayPanel: (panel) => {
      set((state) => {
        state.overlayPanel = panel;
      });
    },
    closeOverlayPanel: () => {
      set((state) => {
        state.overlayPanel = null;
      });
    },
    toggleTaskHub: () => {
      if (get().overlayPanel === "tasks") {
        get().closeOverlayPanel();
        return;
      }
      const selection = workspaceSelectionStore.getState();
      selection.setActiveProjectId("");
      selection.setActiveWorkspaceId("");
      get().setOverlayPanel("tasks");
    },
  })),
);
