import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { overlayPanelStore } from "../state/overlayPanelStore";

/**
 * What the shell does when a workspace or project is activated: an overlay
 * panel closes, and the active workspace shows its tab. Keeping the selection
 * valid does not count as an activation, so it never closes the task hub.
 */
export function startActivationSync(): () => void {
  return workspaceSelectionStore.subscribe((state, previous) => {
    if (state.activation.count === previous.activation.count) return;
    if (state.activation.id.trim()) overlayPanelStore.getState().closeOverlayPanel();
    tabStore.getState().resolveTabForWorkspace(state.activeWorkspaceId);
  });
}
