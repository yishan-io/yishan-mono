import { getQueryScope } from "@renderer/domains/session";
import { getWorkspaces, isWorkspaceListLoaded } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { endTerminalSession } from "../terminalSessionFlows";

const scopeKey = () => {
  const scope = getQueryScope();
  return `${scope.userId}|${scope.daemonId}|${scope.organizationId}`;
};

/**
 * Ends the terminal sessions of workspaces that were closed. A workspace that
 * leaves the list within one scope was closed or deleted (workspaces do not
 * vanish otherwise); a scope change (organization switch) only shows another
 * list, so its sessions stay. The daemon stops the shells itself.
 */
export function startTerminalWorkspaceSync(): () => void {
  let baseline: { scope: string; ids: Set<string> } | undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const scope = scopeKey();
    const ids = new Set(getWorkspaces().map((workspace) => workspace.id));
    const previous = baseline;
    baseline = { scope, ids };
    if (!previous || previous.scope !== scope) return;
    const closed = [...previous.ids].filter((id) => !ids.has(id));
    if (closed.length === 0) return;
    const closedSet = new Set(closed);
    for (const session of Object.values(terminalSessionStore.getState().sessions)) {
      if (closedSet.has(session.workspaceId)) endTerminalSession(session.id);
    }
  });
}
