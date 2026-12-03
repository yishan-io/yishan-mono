import { getWorkspaces } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { fileTreeStore } from "../state/fileTreeStore";

/** Refreshes the file tree when files change; `subscribe` is the daemon event source (tests pass a fake). */
export function startFileTreeEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const { incrementFileTreeRefreshVersion } = fileTreeStore.getState();
  const stopFilesChanged = subscribe("workspace.files.changed", ({ workspaceWorktreePath, changedRelativePaths }) => {
    incrementFileTreeRefreshVersion(workspaceWorktreePath, changedRelativePaths);
  });

  // Changes made while the daemon was unreachable sent no events: reload every tree on reconnect.
  let wasDisconnected = false;
  const stopConnectionStatus = daemonClient.subscribeConnectionStatus((status) => {
    if (status === "disconnected") {
      wasDisconnected = true;
      return;
    }
    if (status === "connected" && wasDisconnected) {
      wasDisconnected = false;
      for (const { localPath } of getWorkspaces()) incrementFileTreeRefreshVersion(localPath);
    }
  });

  return () => {
    stopFilesChanged();
    stopConnectionStatus();
  };
}
