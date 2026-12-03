import { restoreAgentChatSessionsFromDaemon } from "@renderer/domains/agent";
import { refreshProgressingLocalTaskCount } from "@renderer/domains/local-task";
import { sessionStore } from "@renderer/domains/session";
import { restoreTerminalSessionsFromDaemon } from "@renderer/domains/terminal";
import { refreshWorkspaceLists } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { useEffect } from "react";

/**
 * Loads the selected organization's workspaces, then brings back the terminal
 * and agent chat sessions the daemon still runs.
 */
export function useLoadWorkspaces(): void {
  const organizationId = sessionStore((state) => state.selectedOrganizationId);

  useEffect(() => {
    if (!organizationId?.trim()) return;

    let disposed = false;
    const load = async () => {
      await refreshWorkspaceLists();
      if (disposed) return;
      await refreshProgressingLocalTaskCount();
      if (disposed) return;
      await restoreTerminalSessionsFromDaemon(() =>
        daemonClient.call("terminal.listSessions", { includeExited: false }),
      );
      await restoreAgentChatSessionsFromDaemon(() => daemonClient.call("pi.listActiveSessions"));
    };

    void load();
    return () => {
      disposed = true;
    };
  }, [organizationId]);
}
