/**
 * Redirect URIs that sign-in may send a browser back to. The CLI and desktop use a
 * loopback HTTP server; the mobile app uses its own deep link and must prove PKCE.
 */

/** The only deep links the mobile app may ask the sign-in flow to return to. */
export const MOBILE_REDIRECT_URIS: readonly string[] = ["yishan://auth/callback"];

/** The only PKCE challenge method the mobile flow accepts (RFC 7636 S256). */
export const PKCE_CHALLENGE_METHOD_S256 = "S256";

/** base64url(SHA-256(verifier)) without padding is always 43 characters. */
const S256_CODE_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
}

/** Returns the CLI loopback redirect URI (http, loopback host, explicit port), or null when it is not one. */
export function parseCliRedirectUri(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:") {
    return null;
  }

  if (!isLoopbackHost(parsed.hostname)) {
    return null;
  }

  if (!parsed.port) {
    return null;
  }

  return parsed.toString();
}

/** Returns the redirect URI when it is exactly one of MOBILE_REDIRECT_URIS, otherwise null. */
export function parseMobileRedirectUri(value: string | undefined): string | null {
  if (!value || !MOBILE_REDIRECT_URIS.includes(value)) {
    return null;
  }
  return value;
}

/** True when the value has the shape of an S256 code challenge. */
export function isS256CodeChallenge(value: string | undefined): value is string {
  return typeof value === "string" && S256_CODE_CHALLENGE_PATTERN.test(value);
}
