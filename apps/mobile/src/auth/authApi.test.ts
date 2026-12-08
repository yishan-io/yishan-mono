import { describe, expect, it, vi } from "vitest";

import { createAuthApi, isUnauthorizedError } from "@/auth/authApi";
import { AuthApiError, SessionExpiredError } from "@/auth/errors";

const TOKENS = {
  tokenType: "Bearer",
  accessToken: "a",
  accessTokenExpiresIn: 900,
  accessTokenExpiresAt: "2026-12-09T00:15:00.000Z",
  refreshToken: "r",
  refreshTokenExpiresAt: "2027-01-08T00:00:00.000Z",
};

function respondWith(status: number, body: unknown) {
  return vi.fn(async (_input: string, _init?: RequestInit) => Response.json(body, { status }));
}

describe("createAuthApi", () => {
  it("posts the code and verifier to the mobile token endpoint and returns the tokens", async () => {
    const fetchFunction = respondWith(200, TOKENS);
    const api = createAuthApi("https://api.yishan.test/", fetchFunction);

    const tokens = await api.exchangeCode({ code: "c", codeVerifier: "v", redirectUri: "yishan://auth/callback" });

    expect(tokens).toEqual({
      accessToken: "a",
      accessTokenExpiresAt: TOKENS.accessTokenExpiresAt,
      refreshToken: "r",
      refreshTokenExpiresAt: TOKENS.refreshTokenExpiresAt,
    });
    const [url, init] = fetchFunction.mock.calls[0] ?? [];
    expect(url).toBe("https://api.yishan.test/auth/mobile/token");
    expect(JSON.parse(String(init?.body))).toEqual({
      code: "c",
      codeVerifier: "v",
      redirectUri: "yishan://auth/callback",
    });
  });

  it("turns a refused refresh token into SessionExpiredError", async () => {
    const api = createAuthApi("https://api.yishan.test", respondWith(401, { error: "Invalid refresh token" }));

    await expect(api.refresh("r")).rejects.toBeInstanceOf(SessionExpiredError);
  });

  it("reports a refused access token as unauthorized and a bad body as an API error", async () => {
    const refused = createAuthApi("https://api.yishan.test", respondWith(401, { error: "Unauthorized" }));
    const error = await refused.fetchCurrentUser("a").catch((caught: unknown) => caught);
    expect(isUnauthorizedError(error)).toBe(true);

    const malformed = createAuthApi("https://api.yishan.test", respondWith(200, { tokenType: "Bearer" }));
    await expect(malformed.exchangeCode({ code: "c", codeVerifier: "v", redirectUri: "x" })).rejects.toBeInstanceOf(
      AuthApiError,
    );
  });

  it("reads the user from GET /me with the bearer token", async () => {
    const fetchFunction = respondWith(200, { user: { id: "u1", email: "ada@x.io", name: "Ada", avatarUrl: null } });
    const api = createAuthApi("https://api.yishan.test", fetchFunction);

    expect(await api.fetchCurrentUser("a")).toEqual({ id: "u1", email: "ada@x.io", name: "Ada", avatarUrl: null });
    expect(fetchFunction.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: "Bearer a" });
  });
});
