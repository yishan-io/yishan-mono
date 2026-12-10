/** The daemon's code for a call this client may not make (`CodeForbidden` in apps/cli/internal/rpc/errors.go). */
const FORBIDDEN_RPC_CODE = -32007;

/**
 * Whether the daemon refused the call as forbidden. Through the relay this means the method is not allowed
 * remotely, for example on an older daemon that allowed it only in a later release.
 */
export function isForbiddenError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === FORBIDDEN_RPC_CODE;
}
