import { call } from "@renderer/rpc";
import type { AccessTokenResult, AuthStatusResult, OKResult, TokenUpdate } from "@shared/contracts/generated/daemon";

/** Session auth input keeps optional token metadata convenient for callers. */
export type PersistAuthTokensInput = Pick<TokenUpdate, "accessToken"> & Partial<Omit<TokenUpdate, "accessToken">>;

/** The daemon's current access token and optional expiry. */
export type GetAccessTokenOutput = AccessTokenResult;

/** Authentication state without credentials. */
export type CheckAuthStatusOutput = AuthStatusResult;

/** Acknowledgement of daemon logout. */
export type LogoutOutput = OKResult;

/** Acknowledgement of auth configuration reload. */
export type ReloadAuthConfigOutput = OKResult;

/** Persists auth tokens, preserving Go's zero values for omitted metadata. */
export async function persistAuthTokens(input: PersistAuthTokensInput): Promise<OKResult> {
  return call("app.persistAuthTokens", {
    ...input,
    refreshToken: input.refreshToken ?? "",
    accessTokenExpiresAt: input.accessTokenExpiresAt ?? "",
    refreshTokenExpiresAt: input.refreshTokenExpiresAt ?? "",
  });
}

/** Loads the current access token. */
export async function getAccessToken(): Promise<GetAccessTokenOutput> {
  return call("app.getAccessToken");
}

/** Checks authentication without returning credentials. */
export async function checkAuthStatus(): Promise<CheckAuthStatusOutput> {
  return call("app.checkAuthStatus");
}

/** Clears daemon authentication. */
export async function logoutFromDaemon(): Promise<LogoutOutput> {
  return call("app.logout");
}

/** Reloads persisted authentication configuration. */
export async function reloadAuthConfig(): Promise<ReloadAuthConfigOutput> {
  return call("app.reloadAuthConfig");
}
