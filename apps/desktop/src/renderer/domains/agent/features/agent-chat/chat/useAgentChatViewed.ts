import { useEffect } from "react";
import { agentSessionStore } from "../../../state/agentSessionStore";

/**
 * Marks the chat as viewed while its view is on screen (`isActive`) in a
 * focused, visible window; notifications stay quiet for a viewed chat.
 */
export function useAgentChatViewed(sessionId: string, isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;
    const update = () =>
      agentSessionStore.getState().setViewed(sessionId, document.hasFocus() && document.visibilityState === "visible");
    update();
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
      agentSessionStore.getState().setViewed(sessionId, false);
    };
  }, [sessionId, isActive]);
}
