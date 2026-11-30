import { type QueryScope, getQueryScope, sessionStore } from "@renderer/domains/session";
import { refreshWorkspaceLists } from "../queries/workspaceListRefresh";

/**
 * Refetches the workspace lists when the user or the daemon identity changes.
 * The lists are cached per scope, so data loaded before the daemon identity
 * arrived would otherwise not show. Organization switches already reload
 * through the workspace bootstrap.
 */
export function reloadListsOnIdentityChange(dependencies: {
  getScope: () => QueryScope;
  subscribe: (listener: () => void) => () => void;
  reload: () => Promise<void>;
}): () => void {
  let previous = dependencies.getScope();
  return dependencies.subscribe(() => {
    const scope = dependencies.getScope();
    const identityChanged = scope.userId !== previous.userId || scope.daemonId !== previous.daemonId;
    previous = scope;
    if (identityChanged && scope.organizationId) void dependencies.reload();
  });
}

/** Starts the identity-change refetch of the workspace lists. */
export function startWorkspaceListReloadOnIdentityChange(): () => void {
  return reloadListsOnIdentityChange({
    getScope: getQueryScope,
    subscribe: (listener) => sessionStore.subscribe(listener),
    reload: () =>
      refreshWorkspaceLists().catch((error) => console.error("Failed to refresh the workspace lists", error)),
  });
}
