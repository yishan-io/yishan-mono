/**
 * Clears the agent status (working / waiting / done) of a terminal session once the session ends:
 * an agent CLI running in that terminal can no longer report it.
 */
import { terminalSessionStore } from "@renderer/domains/terminal";
import { clearAgentStatusForSession } from "../commands/agentSessionLifecycle";

export function startAgentTerminalSessionSync(): () => void {
  let previousIds = new Set(Object.keys(terminalSessionStore.getState().sessions));
  return terminalSessionStore.subscribe((state) => {
    const ids = new Set(Object.keys(state.sessions));
    for (const id of previousIds) {
      if (!ids.has(id)) {
        clearAgentStatusForSession(id);
      }
    }
    previousIds = ids;
  });
}
