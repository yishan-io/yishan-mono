import { CLAUDE_SETTINGS_KEY, type ClaudeOpenIn, parseClaudeSettings } from "@yishan-io/core";
import { AGENT_SESSION_PROTOCOL, type AgentSessionAgent } from "@yishan-io/core/daemon";
import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";

import { getDaemonClient } from "@/connection/connectionActions";
import { generateId } from "@/ids/generateId";
import { queryClient } from "@/queryClient";
import { workspaceQueryKeys } from "@/workspaces/queryKeys";
import { forgetTab, selectTab } from "@/workspaces/workspaceActions";
import type { SessionKind, WorkspaceSession } from "@/workspaces/workspaceSessions";

/** Claude Code runs in the tab's shell and ends the tab when it quits, as on the desktop. */
const CLAUDE_LAUNCH_INPUT = "exec claude\r";

/** Starts a chat of the agent (ys, or Claude Code in mode B) in the workspace's folder; its key as a tab. */
async function startChat(workspace: WorkspaceRecord, agent: AgentSessionAgent): Promise<string> {
  const sessionId = generateId();
  await getDaemonClient().call("agentSession.start", {
    protocol: AGENT_SESSION_PROTOCOL,
    sessionId,
    tabId: sessionId,
    paneId: `pane-${sessionId}`,
    workspaceId: workspace.id,
    cwd: workspace.localPath,
    ...(agent === "claude" ? { agent } : {}),
  });
  return `ys:${sessionId}`;
}

/** How the desktop's setting opens Claude Code: a chat (the default) or a terminal. */
async function claudeOpenIn(): Promise<ClaudeOpenIn> {
  const stored = await getDaemonClient().call("preferences.get", { scope: "user", key: CLAUDE_SETTINGS_KEY });
  return parseClaudeSettings(stored.found ? stored.value : undefined).openIn;
}

/** Starts the tab's session; its key as a tab. A Claude tab opens as the desktop's setting says. */
async function startTab(workspace: WorkspaceRecord, kind: SessionKind): Promise<string> {
  if (kind === "ys") return startChat(workspace, "ys");
  if (kind === "terminal") return startTerminal(workspace, false);
  return (await claudeOpenIn()) === "chat" ? startChat(workspace, "claude") : startTerminal(workspace, true);
}

/** Starts the user's shell in the workspace, running Claude Code in it for a Claude tab; its key as a tab. */
async function startTerminal(workspace: WorkspaceRecord, isClaude: boolean): Promise<string> {
  const client = getDaemonClient();
  const tabId = generateId();
  const { sessionId } = await client.call("terminal.start", {
    workspaceId: workspace.id,
    command: "",
    tabId,
    paneId: `pane-${tabId}`,
    ...(isClaude ? { agentKind: "claude" } : {}),
  });
  if (isClaude) await client.call("terminal.send", { sessionId, input: CLAUDE_LAUNCH_INPUT });
  return `terminal:${sessionId}`;
}

/** Opens a new tab of the kind in the workspace, on this computer and the desktop, and shows it. */
export async function openNewTab(nodeId: string, workspace: WorkspaceRecord, kind: SessionKind): Promise<void> {
  const key = await startTab(workspace, kind);
  const sessions = key.startsWith("ys:")
    ? workspaceQueryKeys.ysSessions(nodeId)
    : workspaceQueryKeys.terminalSessions(nodeId);
  await queryClient.invalidateQueries({ queryKey: sessions });
  selectTab(nodeId, workspace.id, key);
}

/** Closes a tab: ends its session on the computer, so the desktop closes a terminal's tab too and ends a chat. */
export async function closeTab(nodeId: string, session: WorkspaceSession): Promise<void> {
  const client = getDaemonClient();
  if (session.surface === "chat") {
    await client.call("agentSession.stop", { sessionId: session.sessionId });
  } else {
    await client.call("terminal.stop", { sessionId: session.sessionId });
  }
  const sessions =
    session.surface === "chat" ? workspaceQueryKeys.ysSessions(nodeId) : workspaceQueryKeys.terminalSessions(nodeId);
  await queryClient.invalidateQueries({ queryKey: sessions });
  forgetTab(nodeId, session.workspaceId, session.key);
}
