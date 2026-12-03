import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { workspaceStatusStore } from "../state/workspaceStatusStore";

/**
 * Clears the unread mark of the selected workspace while the app window has focus:
 * when it is selected, when an agent in it reports something, and when the window
 * gets focus back.
 */
export function startClearSelectedUnread(): () => void {
  const clear = () => {
    const { activeWorkspaceId } = workspaceSelectionStore.getState();
    workspaceStatusStore.getState().clearUnread(activeWorkspaceId);
  };

  const clearIfFocused = () => {
    if (document.hasFocus()) clear();
  };

  clearIfFocused();
  const stopSelection = workspaceSelectionStore.subscribe(clearIfFocused);
  const stopUnread = workspaceStatusStore.subscribe(clearIfFocused);
  window.addEventListener("focus", clear);

  return () => {
    stopSelection();
    stopUnread();
    window.removeEventListener("focus", clear);
  };
}
