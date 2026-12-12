import { daemonQueryKey } from "@/connection/queryKeys";

/** Query keys of the workspace data read from one computer's daemon. */
export const workspaceQueryKeys = {
  projects: (nodeId: string) => [...daemonQueryKey(nodeId), "projects"] as const,
  ysSessions: (nodeId: string) => [...daemonQueryKey(nodeId), "ys-sessions"] as const,
  terminalSessions: (nodeId: string) => [...daemonQueryKey(nodeId), "terminal-sessions"] as const,
  /** A folder's past chats. */
  recentChats: (nodeId: string, cwd: string) => [...daemonQueryKey(nodeId), "recent-chats", cwd] as const,
  pullRequest: (nodeId: string, workspaceId: string) =>
    [...daemonQueryKey(nodeId), "pull-request", workspaceId] as const,
  /** One workspace's change queries; without a workspace, those of every workspace. */
  changes: (nodeId: string, workspaceId?: string) =>
    workspaceId ? [...daemonQueryKey(nodeId), "changes", workspaceId] : [...daemonQueryKey(nodeId), "changes"],
};
