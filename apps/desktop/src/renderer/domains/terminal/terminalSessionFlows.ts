import { clearAgentStatusForSession } from "@renderer/domains/agent";
import { enqueueWorkspaceErrorNotice } from "@renderer/domains/workspace";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { terminalRpc } from "./daemon/daemonTerminalClient";
import { recordExplicitlyClosedTerminalTabId } from "./runtime/terminalCloseTombstones";
import { terminalSessionStore } from "./state/terminalSessionStore";

/** A session that already ended (its shell exited, the daemon destroyed it, its workspace closed). */
export function endTerminalSession(id: string): void {
  terminalSessionStore.getState().remove(id);
  clearAgentStatusForSession(id);
}

/** The user closed the session's tab: the daemon closes the shell, and the session ends. */
export function closeTerminalSession(id: string): void {
  const session = terminalSessionStore.getState().sessions[id];
  // A "created" event still on its way must not bring the session back.
  recordExplicitlyClosedTerminalTabId(id);
  const daemonSessionId = session?.daemonSessionId;
  if (daemonSessionId) {
    void terminalRpc()
      .closeSession({ sessionId: daemonSessionId })
      .catch((error) => {
        enqueueWorkspaceErrorNotice({
          title: "Failed to close terminal session",
          message: `Could not clean up terminal session ${daemonSessionId}: ${getErrorMessage(error)}`,
        });
      });
  }
  endTerminalSession(id);
}
