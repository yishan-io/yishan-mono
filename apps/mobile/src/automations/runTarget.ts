import type { AutomationRun } from "@yishan-io/core/daemon/generated";

import type { WorkspaceSession } from "@/workspaces/workspaceSessions";

/** What a run can open on the phone: its chat, or only the workspace it ran in. */
export type RunTarget = { workspaceId: string; sessionKey: string | null };

/**
 * Where a run leads: its chat while that is one of the phone's tabs, else the workspace it created while that is
 * open, else nowhere.
 */
export function runTarget(
  run: Pick<AutomationRun, "sessionId" | "workspaceId">,
  sessions: WorkspaceSession[],
  openWorkspaceIds: ReadonlySet<string>,
): RunTarget | null {
  const session = sessions.find((item) => item.surface === "chat" && item.sessionId === run.sessionId);
  const workspaceId = session?.workspaceId ?? run.workspaceId;
  if (!workspaceId || !openWorkspaceIds.has(workspaceId)) return null;
  return { workspaceId, sessionKey: session?.key ?? null };
}
