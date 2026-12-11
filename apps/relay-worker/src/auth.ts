import { verify } from "hono/jwt";
import type { RelayEnv } from "./env";

const ACCESS_TOKEN_TYPE = "access";
const LEGACY_RELAY_TOKEN_TYPE = "relay";
const BEARER_PREFIX = "Bearer ";

/** Settings needed to verify api-service access tokens. */
export type TokenSettings = {
  secret: string;
  issuer: string;
  audience: string;
};

/**
 * Result of checking a connection token: a user access token, a legacy
 * node-scoped relay token (daemons up to v0.27), or an invalid token.
 */
export type TokenCheck = { kind: "access"; userId: string } | { kind: "legacyRelay" } | { kind: "invalid" };

/** Reads the token from `Authorization: Bearer`, or from the `token` query parameter for WebSocket clients. */
export function extractToken(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (header?.startsWith(BEARER_PREFIX)) {
    return header.slice(BEARER_PREFIX.length).trim() || null;
  }
  const queryToken = new URL(request.url).searchParams.get("token")?.trim();
  return queryToken || null;
}

/** Verifies an HS256 token signed by api-service and tells access tokens from legacy relay tokens. */
export async function checkToken(token: string, settings: TokenSettings): Promise<TokenCheck> {
  let claims: Record<string, unknown>;
  try {
    claims = await verify(token, settings.secret, {
      alg: "HS256",
      iss: settings.issuer,
      aud: settings.audience,
    });
  } catch {
    return { kind: "invalid" };
  }
  if (typeof claims.exp !== "number") {
    return { kind: "invalid" };
  }
  if (claims.type === LEGACY_RELAY_TOKEN_TYPE) {
    return { kind: "legacyRelay" };
  }
  if (claims.type !== ACCESS_TOKEN_TYPE || typeof claims.sub !== "string" || claims.sub === "") {
    return { kind: "invalid" };
  }
  return { kind: "access", userId: claims.sub };
}

/** Checks the request's token against the Worker's JWT settings. */
export async function checkRequestToken(request: Request, env: RelayEnv): Promise<TokenCheck> {
  const token = extractToken(request);
  if (!token) {
    return { kind: "invalid" };
  }
  return checkToken(token, { secret: env.JWT_ACCESS_SECRET, issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE });
}
