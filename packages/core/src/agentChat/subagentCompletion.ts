import type { AgentMessage } from "./messageTypes";

/** Validated terminal child record, independent of custom-message prose and usage. */
export type SubagentCompletion = {
  agentId: string;
  agentName: string;
  status: "completed" | "failed" | "cancelled";
  sessionId?: string;
};

/** Projects only explicitly displayed v1 completions; malformed identities never become navigation targets. */
export function projectSubagentCompletion(message: AgentMessage): SubagentCompletion | null {
  if (message.role === "custom" && message.customType === YS_SUBAGENT_RESULT_TYPE) return projectYsResult(message);
  if (message.role !== "custom" || message.display !== true || message.customType !== "subagent-completion") {
    return null;
  }
  const details = message.details;
  if (!details || details.version !== 1) return null;
  const { agentId, agentName, status, sessionId } = details;
  if (!isNonEmptyTrimmedString(agentId) || typeof agentName !== "string" || !agentName.trim()) return null;
  if (status !== "completed" && status !== "failed" && status !== "cancelled") return null;
  if (sessionId !== undefined && !isNonEmptyTrimmedString(sessionId)) return null;
  return { agentId, agentName, status, ...(sessionId !== undefined ? { sessionId } : {}) };
}

/** The Yishan agent's message that brings a background run's result back to its parent. */
const YS_SUBAGENT_RESULT_TYPE = "subagent_result";

function projectYsResult({ details }: AgentMessage): SubagentCompletion | null {
  if (!details) return null;
  const { runId, role, status, childSessionId } = details;
  if (!isNonEmptyTrimmedString(runId) || typeof role !== "string" || !role.trim()) return null;
  if (status !== "completed" && status !== "failed" && status !== "cancelled") return null;
  if (!isNonEmptyTrimmedString(childSessionId)) return null;
  return { agentId: runId, agentName: role, status, sessionId: childSessionId };
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value;
}
