import { restoreAgentChatSessionsFromDaemon } from "@renderer/domains/agent";
import { loadTerminalSessions } from "@renderer/domains/terminal";
import { isProjectsLoaded, refreshWorkspaceLists } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";

/** The first load of the workspaces: why it failed, and a way to try again. */
export type WorkspacesLoad = { error: string | null; retry: () => void };

/**
 * Loads the workspaces, then brings back the terminal and agent chat sessions
 * the daemon still runs. A first load that failed, as when the daemon was not
 * up yet, runs again once the daemon connects.
 */
export function useLoadWorkspaces(): WorkspacesLoad {
  const [error, setError] = useState<string | null>(null);
  const disposedRef = useRef(false);
  const loadingRef = useRef(false);

  const load = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      await refreshWorkspaceLists();
      if (disposedRef.current) return;
      setError(null);
      await loadTerminalSessions();
      await restoreAgentChatSessionsFromDaemon();
    } catch (loadError) {
      if (!disposedRef.current && !isProjectsLoaded()) setError(getErrorMessage(loadError));
    } finally {
      loadingRef.current = false;
    }
  }, []);

  useEffect(() => {
    disposedRef.current = false;
    void load();
    const stop = daemonClient.subscribeConnectionStatus((status) => {
      if (status === "connected" && !isProjectsLoaded()) void load();
    });
    return () => {
      disposedRef.current = true;
      stop();
    };
  }, [load]);

  return { error, retry: () => void load() };
}
