import type { AgentSessionErrorReason } from "./daemonAgentSessionTypes";

const AGENT_SESSION_ERROR_REASONS: ReadonlySet<string> = new Set<AgentSessionErrorReason>([
  "SESSION_NOT_FOUND",
  "SESSION_EXISTS",
  "SESSION_STOPPING",
  "INVALID_PARAMS",
  "PROTOCOL_MISMATCH",
  "NOTHING_TO_COMPACT",
  "MODEL_NOT_FOUND",
  "PROVIDER_NOT_CONFIGURED",
  "UI_REQUEST_EXPIRED",
  "ABORT_TIMEOUT",
  "HOST_FAILURE",
  "WORKSPACE_CLOSING",
  "LOGIN_UNSUPPORTED",
  "LOGIN_IN_PROGRESS",
  "LOGIN_NOT_FOUND",
]);

function isAgentSessionErrorReason(value: unknown): value is AgentSessionErrorReason {
  return typeof value === "string" && AGENT_SESSION_ERROR_REASONS.has(value);
}

/**
 * Returns the agentSession.* error reason carried in a rejected request's
 * `data.reason`, or null for any other error. Callers branch on the reason,
 * never on the message text.
 */
export function getAgentSessionErrorReason(error: unknown): AgentSessionErrorReason | null {
  if (typeof error !== "object" || error === null || !("data" in error)) {
    return null;
  }
  const { data } = error;
  if (typeof data !== "object" || data === null || !("reason" in data)) {
    return null;
  }
  return isAgentSessionErrorReason(data.reason) ? data.reason : null;
}
