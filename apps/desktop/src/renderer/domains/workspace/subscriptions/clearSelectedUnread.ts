import { workspaceStore } from "../state/workspaceStore";

/**
 * Clears the unread mark of the selected workspace while the app window has focus:
 * when it is selected, when an agent in it reports something, and when the window
 * gets focus back.
 */
export function startClearSelectedUnread(): () => void {
  const clear = () => {
    const { activeWorkspaceId, clearUnread } = workspaceStore.getState();
    clearUnread(activeWorkspaceId);
  };

  const clearIfFocused = () => {
    if (document.hasFocus()) clear();
  };

  clearIfFocused();
  const stop = workspaceStore.subscribe(clearIfFocused);
  window.addEventListener("focus", clear);

  return () => {
    stop();
    window.removeEventListener("focus", clear);
  };
}
