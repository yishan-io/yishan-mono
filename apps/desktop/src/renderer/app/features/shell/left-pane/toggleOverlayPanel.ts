import { workspaceStore } from "@renderer/domains/workspace";
import { type OverlayPanel, layoutStore } from "../../../state/layoutStore";

/** Opens an overlay panel in place of any workspace, or closes it when it is open. */
export function toggleOverlayPanel(panel: OverlayPanel): void {
  const { overlayPanel, setOverlayPanel } = layoutStore.getState();
  if (overlayPanel === panel) {
    setOverlayPanel(null);
    return;
  }
  workspaceStore.getState().setSelection({ projectId: "", workspaceId: "" });
  setOverlayPanel(panel);
}
