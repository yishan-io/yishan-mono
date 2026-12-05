import { restoreAgentChatSessionsFromDaemon } from "@renderer/domains/agent";
import { loadTerminalSessions } from "@renderer/domains/terminal";
import { refreshWorkspaceLists } from "@renderer/domains/workspace";
import { useEffect } from "react";

/** Loads the workspaces, then brings back the terminal and agent chat sessions the daemon still runs. */
export function useLoadWorkspaces(): void {
  useEffect(() => {
    let disposed = false;
    const load = async () => {
      await refreshWorkspaceLists();
      if (disposed) return;
      await loadTerminalSessions();
      await restoreAgentChatSessionsFromDaemon();
    };

    void load();
    return () => {
      disposed = true;
    };
  }, []);
}
