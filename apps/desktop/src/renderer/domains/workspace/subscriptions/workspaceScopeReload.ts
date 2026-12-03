import { getQueryScope, sessionStore } from "@renderer/domains/session";
import { refreshWorkspaceLists } from "../queries/workspaceListRefresh";

/**
 * Refetches the workspace lists when the user or the daemon identity changes.
 * The lists are cached per scope, so data loaded before the daemon identity
 * arrived would otherwise not show. The shell loads the lists itself when the
 * organization changes.
 */
export function startWorkspaceListReloadOnIdentityChange(): () => void {
  let previous = getQueryScope();
  return sessionStore.subscribe(() => {
    const scope = getQueryScope();
    const identityChanged = scope.userId !== previous.userId || scope.daemonId !== previous.daemonId;
    previous = scope;
    if (!identityChanged || !scope.organizationId) return;
    void refreshWorkspaceLists().catch((error) => console.error("Failed to refresh the workspace lists", error));
  });
}
