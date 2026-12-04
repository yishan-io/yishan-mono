import type { AgentSessionErrorReason } from "@shared/contracts/agentSession";

/**
 * Returns the agentSession.* error reason carried in a rejected call's
 * `data.reason`, or null for any other error. Callers branch on the reason,
 * never on the message text.
 */
export function getAgentSessionErrorReason(error: unknown): AgentSessionErrorReason | null {
  const reason = (error as { data?: { reason?: unknown } | null } | null | undefined)?.data?.reason;
  return typeof reason === "string" ? (reason as AgentSessionErrorReason) : null;
}
