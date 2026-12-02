import { enqueueWorkspaceErrorNotice } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { closeDaemonTerminalSession } from "./daemon/daemonTerminalClient";
import { recordExplicitlyClosedTerminalTabId } from "./runtime/terminalCloseTombstones";
import { terminalSessionStore } from "./state/terminalSessionStore";

/** A session that already ended (its shell exited, the daemon destroyed it, its workspace closed). */
export function endTerminalSession(id: string): void {
  terminalSessionStore.getState().remove(id);
}

/** The user closed the session's tab: the daemon closes the shell, and the session ends. */
export function closeTerminalSession(id: string): void {
  const session = terminalSessionStore.getState().sessions[id];
  // A "created" event still on its way must not bring the session back.
  recordExplicitlyClosedTerminalTabId(id);
  const daemonSessionId = session?.daemonSessionId;
  if (daemonSessionId) {
    void closeDaemonTerminalSession({ sessionId: daemonSessionId }).catch((error) => {
      enqueueWorkspaceErrorNotice({
        title: i18n.t("terminal.notice.closeFailed"),
        message: i18n.t("terminal.notice.cleanupFailed", { id: daemonSessionId, error: getErrorMessage(error) }),
      });
    });
  }

  endTerminalSession(id);
}
