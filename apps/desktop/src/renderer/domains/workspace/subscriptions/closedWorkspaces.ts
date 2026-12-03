import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { getWorkspaces, isWorkspaceListLoaded } from "../state/workspaceLookups";
import { workspaceStatusStore } from "../state/workspaceStatusStore";

const scopeKey = () => {
  const scope = getQueryScope();
  return `${scope.userId}|${scope.daemonId}|${scope.organizationId}`;
};

/**
 * Reports the workspaces that were closed. A workspace that leaves the list within one scope
 * was closed or deleted (workspaces do not vanish otherwise); a scope change (organization
 * switch) only shows another list.
 */
export function subscribeClosedWorkspaces(onClosed: (workspaceIds: Set<string>) => void): () => void {
  let baseline: { scope: string; ids: Set<string> } | undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const scope = scopeKey();
    const ids = new Set(getWorkspaces().map((workspace) => workspace.id));
    const previous = baseline;
    baseline = { scope, ids };
    if (!previous || previous.scope !== scope) return;
    const closed = new Set([...previous.ids].filter((id) => !ids.has(id)));
    if (closed.size > 0) onClosed(closed);
  });
}

/** Drops the status of closed workspaces. */
export function startWorkspaceStatusCleanup(): () => void {
  return subscribeClosedWorkspaces((ids) => workspaceStatusStore.getState().forgetWorkspaces(ids));
}
