import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { layoutStore } from "../../../state/layoutStore";

/** Opens the task hub in place of any workspace, or closes it when it is open. */
export function toggleTaskHub(): void {
  const { overlayPanel, setOverlayPanel } = layoutStore.getState();
  if (overlayPanel === "tasks") {
    setOverlayPanel(null);
    return;
  }
  const selection = workspaceSelectionStore.getState();
  selection.setActiveProjectId("");
  selection.setActiveWorkspaceId("");
  setOverlayPanel("tasks");
}
