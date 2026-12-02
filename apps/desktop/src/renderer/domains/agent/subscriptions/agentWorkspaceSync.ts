import { getQueryScope } from "@renderer/domains/session";
import { getWorkspaces, isWorkspaceListLoaded } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { releaseAgentSession } from "../agentSessionFlows";
import { agentSessionStore } from "../state/agentSessionStore";
import { chatStore } from "../state/chatStore";

const scopeKey = () => {
  const scope = getQueryScope();
  return `${scope.userId}|${scope.daemonId}|${scope.organizationId}`;
};

/**
 * Drops the agent chats and task counts of workspaces that were closed. A workspace that leaves
 * the list within one scope was closed or deleted (workspaces do not vanish
 * otherwise); a scope change (organization switch) only shows another list, so
 * its chats stay. The daemon stops the Pi processes itself.
 */
export function startAgentWorkspaceSync(): () => void {
  let baseline: { scope: string; ids: Set<string> } | undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const scope = scopeKey();
    const ids = new Set(getWorkspaces().map((workspace) => workspace.id));
    const previous = baseline;
    baseline = { scope, ids };
    if (!previous || previous.scope !== scope) return;
    const closed = new Set([...previous.ids].filter((id) => !ids.has(id)));
    if (closed.size === 0) return;
    chatStore.getState().removeWorkspaceTaskCounts([...closed]);
    for (const session of Object.values(agentSessionStore.getState().sessions)) {
      if (closed.has(session.workspaceId)) releaseAgentSession(session.id);
    }
  });
}
