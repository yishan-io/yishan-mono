import { createHash, randomBytes } from "node:crypto";

import type { AuthApi } from "@/auth/authApi";
import type { PkceCrypto } from "@/auth/pkce";
import type { TokenStorage } from "@/auth/tokenManager";
import type { StoredTokens } from "@/auth/tokens";

/** PKCE crypto over node:crypto, for tests. */
export const nodePkceCrypto: PkceCrypto = {
  getRandomBytes: (byteCount) => new Uint8Array(randomBytes(byteCount)),
  sha256Base64: async (text) => createHash("sha256").update(text).digest("base64"),
};

/** In-memory token storage, for tests. */
export function createMemoryTokenStorage(initial: StoredTokens | null = null): TokenStorage & {
  current(): StoredTokens | null;
} {
  let stored = initial;
  return {
    load: async () => stored,
    save: async (tokens) => {
      stored = tokens;
    },
    clear: async () => {
      stored = null;
    },
    current: () => stored,
  };
}

/** Tokens whose access and refresh tokens expire the given number of ms after `now`. */
export function buildTokens(now: number, accessInMs: number, refreshInMs: number, suffix = "1"): StoredTokens {
  return {
    accessToken: `access-${suffix}`,
    accessTokenExpiresAt: new Date(now + accessInMs).toISOString(),
    refreshToken: "refresh",
    refreshTokenExpiresAt: new Date(now + refreshInMs).toISOString(),
  };
}

/** An AuthApi whose methods fail unless a test replaces them. */
export function createFakeAuthApi(overrides: Partial<AuthApi> = {}): AuthApi {
  const unexpected = async (): Promise<never> => {
    throw new Error("unexpected AuthApi call");
  };
  return {
    exchangeCode: unexpected,
    refresh: unexpected,
    revoke: unexpected,
    fetchCurrentUser: unexpected,
    ...overrides,
  };
}
