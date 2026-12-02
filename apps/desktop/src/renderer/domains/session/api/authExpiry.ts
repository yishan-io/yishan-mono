import { RestApiError } from "@renderer/transport/rest/restClient";

/**
 * REST auth expiry, the session boundary over the REST client: Views and App
 * runtimes may not import `api/` themselves.
 */
export { onAuthExpired as subscribeAuthExpired, resetAuthExpiredState } from "@renderer/transport/rest/restClient";

/** True when the error is a 401 auth-expired REST error. */
export function isAuthExpiredError(error: unknown): boolean {
  return error instanceof RestApiError && error.status === 401;
}
