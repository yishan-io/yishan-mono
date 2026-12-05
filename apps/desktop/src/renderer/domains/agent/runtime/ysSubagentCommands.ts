import { daemonClient } from "@renderer/transport/daemon";
import type { AgentSessionListRolesResult, AgentSessionStartSubagentResult } from "@shared/contracts/generated/daemon";
import { agentChatStore } from "../state/agentChatStore";

/**
 * The user's own subagent commands for a Yishan agent chat: stop a run, start
 * one (/agent) and list the roles (/agents).
 */

/**
 * Stops a run. The row shows "cancelling" until the run's end arrives as an
 * event; a refused stop shows "failed".
 */
export async function stopYsSubagent(tabId: string, run: { childSessionId: string; runId: string }): Promise<void> {
  const { childSessionId, runId } = run;
  agentChatStore.getState().setSubagentCancelState(tabId, childSessionId, { status: "cancelling" });
  try {
    await daemonClient.call("agentSession.stopSubagent", { runId });
    agentChatStore.getState().clearSubagentCancelState(tabId, childSessionId);
  } catch (error) {
    agentChatStore.getState().setSubagentCancelState(tabId, childSessionId, { status: "failed" });
    console.warn("[ysSubagentCommands] stopping a subagent failed", { tabId, runId, error });
  }
}

/** Starts a run in the background; its result comes back to the chat when it ends. */
export function startYsSubagent(
  sessionId: string,
  role: string,
  prompt: string,
): Promise<AgentSessionStartSubagentResult> {
  return daemonClient.call("agentSession.startSubagent", { sessionId, role, prompt });
}

/** The subagent roles, and the role files that could not be read. */
export function listYsSubagentRoles(): Promise<AgentSessionListRolesResult> {
  return daemonClient.call("agentSession.listRoles");
}
