/**
 * Session Domain public API (Domains plan D3).
 *
 * Exports the stable command surface, session model types, the public State
 * surfaces (selectors + actions), the read Store, and the read-only React
 * hooks. Cross-Domain code imports session through this file only.
 */
export type { SessionUser } from "./sessionTypes";
export { resetAuthExpiredState, subscribeAuthExpired } from "./api/authExpiry";
export { sessionQueries } from "./queries/sessionQueries";
export { updateLanguagePreference } from "./api/sessionApi";
export { sessionStore } from "./state/sessionStore";
export { login, logout } from "./authFlows";
export { getQueryScope, type QueryScope } from "./queryScope";
export { useSessionBootstrap } from "./hooks/useSessionBootstrap";
export { useQueryScope } from "./hooks/useQueryScope";
export { LoginView } from "./features/login/LoginView";
export { trackSessionScope } from "./sessionScope";
