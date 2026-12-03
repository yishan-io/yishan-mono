import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { closeDaemonTerminalSession } from "../../daemon/daemonTerminalClient";
import { rememberClosedSession } from "../../state/closedSessions";
import { terminalSessionStore } from "../../state/terminalSessionStore";

/** The user closed the session's tab: the session goes away and the daemon ends its shell. */
export function closeSession(id: string): void {
  const { sessions, remove } = terminalSessionStore.getState();
  const daemonSessionId = sessions[id]?.daemonSessionId;
  rememberClosedSession(id);
  remove(id);
  if (!daemonSessionId) return;
  void closeDaemonTerminalSession({ sessionId: daemonSessionId }).catch((error) => {
    showToast({
      severity: "error",
      title: i18n.t("terminal.notice.closeFailed"),
      message: i18n.t("terminal.notice.cleanupFailed", { id: daemonSessionId, error: getErrorMessage(error) }),
    });
  });
}
