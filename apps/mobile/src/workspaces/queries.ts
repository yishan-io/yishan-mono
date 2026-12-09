import { queryOptions } from "@tanstack/react-query";
import { processGitChangeSections } from "@yishan-io/core/git";

import { getDaemonClient } from "@/connection/connectionActions";
import { workspaceQueryKeys } from "@/workspaces/queryKeys";
import { toTerminalSessions, toYsSessions } from "@/workspaces/workspaceSessions";

/** Projects with their workspaces; `workspace.snapshot.changed` marks it outdated. */
export function projectsQueryOptions(nodeId: string) {
  return queryOptions({
    queryKey: workspaceQueryKeys.projects(nodeId),
    queryFn: () => getDaemonClient().call("project.listWithWorkspaces"),
  });
}

/** The open ys chats of every workspace, with their status. */
export function ysSessionsQueryOptions(nodeId: string) {
  return queryOptions({
    queryKey: workspaceQueryKeys.ysSessions(nodeId),
    queryFn: async () => toYsSessions((await getDaemonClient().call("agentSession.listActive")).sessions),
  });
}

/** The running terminal sessions of every workspace, with their agent's status. */
export function terminalSessionsQueryOptions(nodeId: string) {
  return queryOptions({
    queryKey: workspaceQueryKeys.terminalSessions(nodeId),
    queryFn: async () => toTerminalSessions(await getDaemonClient().call("terminal.listSessions", {})),
  });
}

/** A workspace's working-tree changes. Git may be busy (index.lock) while an agent works, so a failure is tried again. */
export function changeListQueryOptions(nodeId: string, workspaceId: string) {
  return queryOptions({
    queryKey: [...workspaceQueryKeys.changes(nodeId, workspaceId), "list"],
    queryFn: async () => processGitChangeSections(await getDaemonClient().call("git.listChanges", { workspaceId })),
    retry: 2,
  });
}

/** A workspace's commits on top of its target branch. */
export function branchSummaryQueryOptions(nodeId: string, workspaceId: string, targetBranch: string) {
  return queryOptions({
    queryKey: [...workspaceQueryKeys.changes(nodeId, workspaceId), "branch", targetBranch],
    queryFn: () => getDaemonClient().call("git.branchDiffSummary", { workspaceId, targetBranch }),
    retry: 2,
  });
}
