import type { Draft } from "immer";
import type { ToolExecutionObservation } from "../chat/agentChatToolExecution";
import type { AgentChatSessionData } from "./agentChatStoreSession";
import { refreshSessionTranscript } from "./agentChatStoreTranscript";

/** Records what a tool execution event reported. */
export function applySessionToolExecution(
  session: Draft<AgentChatSessionData>,
  { callId, state }: ToolExecutionObservation,
): void {
  if (session.toolExecutions[callId] === state) return;
  session.toolExecutions[callId] = state;
  refreshSessionTranscript(session);
}

/** Ends the executions that still run; without a result nothing says how a settled one went. */
export function settleSessionToolExecutions(
  session: Draft<AgentChatSessionData>,
  reason: "settled" | "interrupted",
): void {
  for (const [callId, state] of Object.entries(session.toolExecutions)) {
    if (state !== "running") continue;
    if (reason === "interrupted") session.toolExecutions[callId] = "interrupted";
    else delete session.toolExecutions[callId];
  }

  refreshSessionTranscript(session);
}
