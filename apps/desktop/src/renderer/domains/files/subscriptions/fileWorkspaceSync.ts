import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { fileSessionStore } from "../state/fileSessionStore";

/** Drops the file sessions of closed workspaces. */
export function startFileWorkspaceSync(): () => void {
  return subscribeClosedWorkspaces((closed) => {
    for (const id of closed) fileSessionStore.getState().removeWorkspace(id);
  });
}
