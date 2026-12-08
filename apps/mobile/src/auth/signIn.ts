import type { AuthApi } from "@/auth/authApi";
import { type PkceCrypto, createPkcePair } from "@/auth/pkce";
import { type SignInProvider, buildSignInUrl, parseSignInCallback } from "@/auth/signInUrl";
import type { StoredTokens } from "@/auth/tokens";

/** Result of the system auth browser: the app link it ended on, or that the user left. */
export type AuthSessionResult = { type: "success"; url: string } | { type: "cancelled" };

/** Opens the sign-in URL in the system auth browser and waits for the redirect. */
export type OpenAuthSession = (signInUrl: string, redirectUri: string) => Promise<AuthSessionResult>;

/** What a sign-in needs from the outside world. */
export type SignInDependencies = {
  apiBaseUrl: string;
  redirectUri: string;
  crypto: PkceCrypto;
  openAuthSession: OpenAuthSession;
  api: AuthApi;
};

/** Runs one browser sign-in with PKCE. Returns null when the user closes the browser. */
export async function runSignIn(provider: SignInProvider, deps: SignInDependencies): Promise<StoredTokens | null> {
  const pkce = await createPkcePair(deps.crypto);
  const signInUrl = buildSignInUrl(deps.apiBaseUrl, provider, {
    redirectUri: deps.redirectUri,
    state: pkce.state,
    codeChallenge: pkce.codeChallenge,
  });

  const result = await deps.openAuthSession(signInUrl, deps.redirectUri);
  if (result.type !== "success") {
    return null;
  }

  const code = parseSignInCallback(result.url, pkce.state);
  return deps.api.exchangeCode({ code, codeVerifier: pkce.codeVerifier, redirectUri: deps.redirectUri });
}
