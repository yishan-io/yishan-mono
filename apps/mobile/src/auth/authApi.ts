import { AuthApiError, SessionExpiredError } from "@/auth/errors";
import { type CurrentUser, type StoredTokens, parseCurrentUser, parseStoredTokens } from "@/auth/tokens";

const HTTP_UNAUTHORIZED = 401;

/** The api-service calls sign-in needs. */
export type AuthApi = {
  /** Trades the one-time sign-in code and the PKCE verifier for tokens. */
  exchangeCode(request: { code: string; codeVerifier: string; redirectUri: string }): Promise<StoredTokens>;
  /** Gets a new access token; throws SessionExpiredError when the refresh token is no longer valid. */
  refresh(refreshToken: string): Promise<StoredTokens>;
  revoke(refreshToken: string): Promise<void>;
  fetchCurrentUser(accessToken: string): Promise<CurrentUser>;
};

type FetchFunction = (input: string, init?: RequestInit) => Promise<Response>;

async function readJson(response: Response, what: string): Promise<unknown> {
  if (!response.ok) {
    throw new AuthApiError(response.status, `${what} failed (HTTP ${response.status})`);
  }
  return response.json();
}

function requireTokens(body: unknown, what: string): StoredTokens {
  const tokens = parseStoredTokens(body);
  if (!tokens) {
    throw new AuthApiError(0, `${what} returned no tokens`);
  }
  return tokens;
}

/** Creates the api-service client for sign-in, refresh, revoke and the current user. */
export function createAuthApi(apiBaseUrl: string, fetchFunction: FetchFunction = fetch): AuthApi {
  const baseUrl = apiBaseUrl.replace(/\/+$/, "");
  const postJson = (path: string, body: unknown) =>
    fetchFunction(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  return {
    async exchangeCode(request) {
      const response = await postJson("/auth/mobile/token", request);
      return requireTokens(await readJson(response, "Sign-in"), "Sign-in");
    },

    async refresh(refreshToken) {
      const response = await postJson("/auth/refresh", { refreshToken });
      if (response.status === HTTP_UNAUTHORIZED) {
        throw new SessionExpiredError();
      }
      return requireTokens(await readJson(response, "Token refresh"), "Token refresh");
    },

    async revoke(refreshToken) {
      const response = await postJson("/auth/revoke", { refreshToken });
      await readJson(response, "Sign-out");
    },

    async fetchCurrentUser(accessToken) {
      const response = await fetchFunction(`${baseUrl}/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const user = parseCurrentUser(await readJson(response, "Loading your account"));
      if (!user) {
        throw new AuthApiError(0, "Loading your account returned no user");
      }
      return user;
    },
  };
}

/** True for an api-service answer that the access token was not accepted. */
export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof AuthApiError && error.status === HTTP_UNAUTHORIZED;
}
