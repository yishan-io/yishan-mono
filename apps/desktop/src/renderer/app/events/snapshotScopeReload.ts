import type { QueryScope } from "@renderer/domains/session";

/**
 * Loads the workspace snapshot again when the user or the daemon identity
 * changes. The snapshot is cached per scope, so data loaded before the daemon
 * identity arrived would otherwise not show. Organization switches already
 * reload through the workspace bootstrap.
 */
export function reloadSnapshotOnIdentityChange(dependencies: {
  getScope: () => QueryScope;
  subscribe: (listener: () => void) => () => void;
  loadSnapshot: () => Promise<void>;
}): () => void {
  let previous = dependencies.getScope();
  return dependencies.subscribe(() => {
    const scope = dependencies.getScope();
    const identityChanged = scope.userId !== previous.userId || scope.daemonId !== previous.daemonId;
    previous = scope;
    if (identityChanged && scope.organizationId) void dependencies.loadSnapshot();
  });
}
