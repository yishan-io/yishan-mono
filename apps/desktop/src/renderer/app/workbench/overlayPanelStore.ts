import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { create } from "zustand";

/** Which overlay panel (if any) is shown in place of the main pane. */
export type OverlayPanel = "overview" | "tasks" | "scheduledJob";

export type OverlayPanelState = {
  overlayPanel: OverlayPanel | null;
  setOverlayPanel: (panel: OverlayPanel | null) => void;
  closeOverlayPanel: () => void;
  /** Opens the task hub in place of any workspace, or closes it when it is open. */
  toggleTaskHub: () => void;
};

export const overlayPanelStore = create<OverlayPanelState>()((set, get) => ({
  overlayPanel: null,
  setOverlayPanel: (panel) => set({ overlayPanel: panel }),
  closeOverlayPanel: () => set({ overlayPanel: null }),
  toggleTaskHub: () => {
    if (get().overlayPanel === "tasks") {
      set({ overlayPanel: null });
      return;
    }
    const selection = workspaceSelectionStore.getState();
    selection.setActiveProjectId("");
    selection.setActiveWorkspaceId("");
    set({ overlayPanel: "tasks" });
  },
}));
