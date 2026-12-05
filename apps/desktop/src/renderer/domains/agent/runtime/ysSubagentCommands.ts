import { daemonClient } from "@renderer/transport/daemon";
import type {
  AgentSessionListRolesResult,
  AgentSessionStartSubagentResult,
  SubagentRun,
} from "@shared/contracts/generated/daemon";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { sendYsPrompt } from "./ysCommands";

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

/**
 * Sends what the user typed in a subagent's view: it steers the run at work,
 * or else gives the subagent a follow-up task as a new run, which keeps what
 * it did before.
 */
export async function sendYsSubagentPrompt(
  childSessionId: string,
  message: string,
  images: { data: string; mimeType: string }[],
): Promise<void> {
  const parentId = agentSessionStore.getState().sessions[childSessionId]?.parentSessionId;
  const run = parentId ? latestRun(parentId, childSessionId) : undefined;
  if (!parentId || !run) throw new Error("Open the parent chat to give this subagent more work.");
  if (run.status === "queued" || run.status === "running") {
    await sendYsPrompt({ sessionId: childSessionId, message, images });
    return;
  }

  if (images.length > 0) throw new Error("A follow-up task for a subagent takes text only.");
  await daemonClient.call("agentSession.continueSubagent", { sessionId: parentId, runId: run.runId, prompt: message });
}

/** The child's newest run, as its parent chat knows it. */
function latestRun(parentId: string, childSessionId: string): SubagentRun | undefined {
  const runs = Object.values(agentChatStore.getState().sessionsByTabId[parentId]?.ysSubagentRuns ?? {});
  return runs
    .filter((run) => run.childSessionId === childSessionId)
    .reduce<SubagentRun | undefined>(
      (latest, run) => (latest && latest.startedAt > run.startedAt ? latest : run),
      undefined,
    );
}

/** The subagent roles, and the role files that could not be read. */
export function listYsSubagentRoles(): Promise<AgentSessionListRolesResult> {
  return daemonClient.call("agentSession.listRoles");
}
