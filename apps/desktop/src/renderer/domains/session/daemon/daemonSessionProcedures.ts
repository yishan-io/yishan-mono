import { call } from "@renderer/rpc";
import type {
  AccessTokenResult,
  AuthStatusResult,
  FinishLoginResult,
  OKResult,
  StartLoginResult,
  TokenUpdate,
} from "@shared/contracts/generated/daemon";

/** Session auth input keeps optional token metadata convenient for callers. */
export type PersistAuthTokensInput = Pick<TokenUpdate, "accessToken"> & Partial<Omit<TokenUpdate, "accessToken">>;

/** The daemon's current access token and optional expiry. */
export type GetAccessTokenOutput = AccessTokenResult;

/** Authentication state without credentials. */
export type CheckAuthStatusOutput = AuthStatusResult;

/** Acknowledgement of daemon logout. */
export type LogoutOutput = OKResult;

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

/** Starts a daemon-owned browser login; the caller opens the returned authorization URL. */
export async function startLogin(): Promise<StartLoginResult> {
  return call("app.startLogin", {});
}

/** The daemon gives up waiting for the OAuth callback after two minutes. */
const FINISH_LOGIN_TIMEOUT_MS = 150_000;

/** Waits for the browser login to complete; the daemon persists the new tokens. */
export async function finishLogin(): Promise<FinishLoginResult> {
  return call("app.finishLogin", undefined, FINISH_LOGIN_TIMEOUT_MS);
}
