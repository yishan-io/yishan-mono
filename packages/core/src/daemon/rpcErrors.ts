import type { AgentSessionErrorReason } from "./agentSession";

/** The daemon's code for a call this client may not make (`CodeForbidden` in apps/cli/internal/rpc/errors.go). */
const FORBIDDEN_RPC_CODE = -32007;
/** The daemon's code for something that does not exist (`CodeNotFound` in apps/cli/internal/rpc/errors.go). */
const NOT_FOUND_RPC_CODE = -32004;

function hasRpcCode(error: unknown, code: number): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

/**
 * Whether the daemon refused the call as forbidden. Through the relay this means the method is not allowed
 * remotely, for example on an older daemon that allowed it only in a later release.
 */
export function isForbiddenError(error: unknown): boolean {
  return hasRpcCode(error, FORBIDDEN_RPC_CODE);
}

/** Whether the daemon answered that what was asked for does not exist. */
export function isNotFoundError(error: unknown): boolean {
  return hasRpcCode(error, NOT_FOUND_RPC_CODE);
}

/**
 * Returns the agentSession.* error reason carried in a rejected call's
 * `data.reason`, or null for any other error. Callers branch on the reason,
 * never on the message text.
 */
export function getAgentSessionErrorReason(error: unknown): AgentSessionErrorReason | null {
  const reason = (error as { data?: { reason?: unknown } | null } | null | undefined)?.data?.reason;
  return typeof reason === "string" ? (reason as AgentSessionErrorReason) : null;
}
