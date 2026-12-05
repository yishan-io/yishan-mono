import { getQueryScope, sessionStore } from "@renderer/domains/session";
import { refreshWorkspaceLists } from "../queries/workspaceCache";

/**
 * Refetches the workspace lists when the daemon identity changes. The lists
 * are cached per scope, so data loaded before the daemon identity arrived
 * would otherwise not show.
 */
export function startWorkspaceListReloadOnIdentityChange(): () => void {
  let previous = getQueryScope();
  return sessionStore.subscribe(() => {
    const scope = getQueryScope();
    const identityChanged = scope.daemonId !== previous.daemonId;
    previous = scope;
    if (!identityChanged) return;
    void refreshWorkspaceLists().catch((error) => console.error("Failed to refresh the workspace lists", error));
  });
}
