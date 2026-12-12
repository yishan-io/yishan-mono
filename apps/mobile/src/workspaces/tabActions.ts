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
const CLAUDE_LAUNCH_COMMAND = "exec claude";

/**
 * Starts a chat of the agent (ys, or Claude Code in mode B) in the workspace's folder, or continues the stored
 * session of the given id; its key as a tab.
 */
export async function startChat(
  workspace: WorkspaceRecord,
  agent: AgentSessionAgent,
  sessionId = generateId(),
): Promise<string> {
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
export async function claudeOpenIn(): Promise<ClaudeOpenIn> {
  const stored = await getDaemonClient().call("preferences.get", { scope: "user", key: CLAUDE_SETTINGS_KEY });
  return parseClaudeSettings(stored.found ? stored.value : undefined).openIn;
}

/** Starts the tab's session; its key as a tab. A Claude tab opens as the desktop's setting says. */
async function startTab(workspace: WorkspaceRecord, kind: SessionKind): Promise<string> {
  if (kind === "ys") return startChat(workspace, "ys");
  if (kind === "terminal") return `terminal:${await startTerminal(workspace)}`;
  return (await claudeOpenIn()) === "chat" ? startChat(workspace, "claude") : startClaudeTerminal(workspace);
}

/** Starts the user's shell in the workspace, for the agent it will run, if any; its session id. */
async function startTerminal(workspace: WorkspaceRecord, agentKind?: "claude"): Promise<string> {
  const tabId = generateId();
  const { sessionId } = await getDaemonClient().call("terminal.start", {
    workspaceId: workspace.id,
    command: "",
    tabId,
    paneId: `pane-${tabId}`,
    ...(agentKind ? { agentKind } : {}),
  });
  return sessionId;
}

/** Runs Claude Code in a new terminal, continuing the session to resume, if any; its key as a tab. */
export async function startClaudeTerminal(workspace: WorkspaceRecord, options?: { resume: string }): Promise<string> {
  const sessionId = await startTerminal(workspace, "claude");
  // The daemon lists only sessions whose id is letters, digits and dashes, so it is safe in a command line.
  const command = options ? `${CLAUDE_LAUNCH_COMMAND} --resume ${options.resume}` : CLAUDE_LAUNCH_COMMAND;
  await getDaemonClient().call("terminal.send", { sessionId, input: `${command}\r` });
  return `terminal:${sessionId}`;
}

/** Shows a tab just started in the workspace, once the session list has it. */
export async function showStartedTab(nodeId: string, workspace: WorkspaceRecord, key: string): Promise<void> {
  const sessions = key.startsWith("ys:")
    ? workspaceQueryKeys.ysSessions(nodeId)
    : workspaceQueryKeys.terminalSessions(nodeId);
  await queryClient.invalidateQueries({ queryKey: sessions });
  selectTab(nodeId, workspace.id, key);
}

/** Opens a new tab of the kind in the workspace, on this computer and the desktop, and shows it. */
export async function openNewTab(nodeId: string, workspace: WorkspaceRecord, kind: SessionKind): Promise<void> {
  await showStartedTab(nodeId, workspace, await startTab(workspace, kind));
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
