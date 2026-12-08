import { SignInError } from "@/auth/errors";

/** Sign-in providers api-service supports. */
export type SignInProvider = "github" | "google";

// React Native's URL/URLSearchParams leave most methods unimplemented, so query strings are
// built and read by hand here.

function buildQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}

function readQuery(url: string): Map<string, string> {
  const query = url.split("#")[0]?.split("?")[1] ?? "";
  const params = new Map<string, string>();
  for (const pair of query.split("&")) {
    if (!pair) {
      continue;
    }
    const [key = "", value = ""] = pair.split("=");
    params.set(decodeURIComponent(key), decodeURIComponent(value.replace(/\+/g, " ")));
  }
  return params;
}

/** Builds the api-service URL that starts a mobile sign-in with PKCE. */
export function buildSignInUrl(
  apiBaseUrl: string,
  provider: SignInProvider,
  request: { redirectUri: string; state: string; codeChallenge: string },
): string {
  const query = buildQuery({
    mode: "mobile",
    redirect_uri: request.redirectUri,
    state: request.state,
    code_challenge: request.codeChallenge,
    code_challenge_method: "S256",
  });
  return `${apiBaseUrl.replace(/\/+$/, "")}/auth/${provider}?${query}`;
}

/** Reads the one-time code from the app link api-service redirected to, after checking `state`. */
export function parseSignInCallback(callbackUrl: string, expectedState: string): string {
  const params = readQuery(callbackUrl);
  if (params.get("state") !== expectedState) {
    throw new SignInError("Sign-in was answered for another request. Try again.");
  }
  const code = params.get("code");
  if (!code) {
    throw new SignInError("Sign-in did not return a code. Try again.");
  }
  return code;
}
