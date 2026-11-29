/**
 * Session Domain public API (Domains plan D3).
 *
 * Exports the stable command surface, session model types, the public State
 * surfaces (selectors + actions), the read Store, and the read-only React
 * hooks. Cross-Domain code imports session through this file only.
 */
export type { SessionUser } from "./sessionTypes";
export {
  getSessionBootstrapData,
  isAuthExpiredError,
  resetAuthExpiredState,
  subscribeAuthExpired,
  subscribeDaemonConnectionStatus,
  subscribeDaemonInfoRefresh,
  subscribeDaemonInfoRefreshed,
} from "./commands/sessionCommands";
export { updateLanguagePreference } from "./api/sessionApi";
export { checkAuthStatus, getAccessToken, logoutFromDaemon, reloadAuthConfig } from "./daemon/daemonSessionProcedures";
export { sessionStore } from "./state/sessionStore";
export { getQueryScope, type QueryScope } from "./queryScope";
export { useQueryScope } from "./hooks/useQueryScope";
