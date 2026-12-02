import { getQueryScope } from "@renderer/domains/session";
import { getWorkspaces, isWorkspaceListLoaded } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { browserSessionStore } from "../state/browserSessionStore";

const scopeKey = () => {
  const scope = getQueryScope();
  return `${scope.userId}|${scope.daemonId}|${scope.organizationId}`;
};

/**
 * Drops the browser sessions of workspaces that were closed. A workspace that
 * leaves the list within one scope was closed or deleted (workspaces do not
 * vanish otherwise); a scope change (organization switch) only shows another
 * list, so its sessions stay.
 */
export function startBrowserWorkspaceSync(): () => void {
  let baseline: { scope: string; ids: Set<string> } | undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const scope = scopeKey();
    const ids = new Set(getWorkspaces().map((workspace) => workspace.id));
    const previous = baseline;
    baseline = { scope, ids };
    if (!previous || previous.scope !== scope) return;
    for (const id of previous.ids) {
      if (!ids.has(id)) browserSessionStore.getState().removeWorkspace(id);
    }
  });
}
