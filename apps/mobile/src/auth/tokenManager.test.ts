import { describe, expect, it, vi } from "vitest";

import { AuthApiError, SessionExpiredError } from "@/auth/errors";
import { buildTokens, createFakeAuthApi, createMemoryTokenStorage } from "@/auth/testSupport";
import { ACCESS_TOKEN_REFRESH_MARGIN_MS, TokenManager } from "@/auth/tokenManager";

const NOW = Date.parse("2026-12-09T00:00:00Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const now = () => NOW;

describe("TokenManager.loadSessionState", () => {
  it("is signedOut without tokens and signedIn with a live refresh token", async () => {
    expect(await new TokenManager(createMemoryTokenStorage(), createFakeAuthApi(), now).loadSessionState()).toBe(
      "signedOut",
    );
    const storage = createMemoryTokenStorage(buildTokens(NOW, -MINUTE, DAY));
    expect(await new TokenManager(storage, createFakeAuthApi(), now).loadSessionState()).toBe("signedIn");
  });

  it("reports expired and forgets the tokens when the refresh token has run out", async () => {
    const storage = createMemoryTokenStorage(buildTokens(NOW, -DAY, -MINUTE));

    expect(await new TokenManager(storage, createFakeAuthApi(), now).loadSessionState()).toBe("expired");
    expect(storage.current()).toBeNull();
  });
});

describe("TokenManager.getAccessToken", () => {
  it("returns the stored access token while it has more than the margin left", async () => {
    const storage = createMemoryTokenStorage(buildTokens(NOW, ACCESS_TOKEN_REFRESH_MARGIN_MS + MINUTE, DAY));
    const manager = new TokenManager(storage, createFakeAuthApi(), now);

    expect(await manager.getAccessToken()).toBe("access-1");
  });

  it("refreshes ahead of expiry, saves the new tokens, and runs one refresh for parallel callers", async () => {
    const storage = createMemoryTokenStorage(buildTokens(NOW, MINUTE / 2, DAY));
    const refresh = vi.fn(async () => buildTokens(NOW, 15 * MINUTE, DAY, "2"));
    const manager = new TokenManager(storage, createFakeAuthApi({ refresh }), now);

    const tokens = await Promise.all([manager.getAccessToken(), manager.getAccessToken()]);

    expect(tokens).toEqual(["access-2", "access-2"]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(storage.current()?.accessToken).toBe("access-2");
  });

  it("throws SessionExpiredError and forgets the tokens when the server refuses the refresh token", async () => {
    const storage = createMemoryTokenStorage(buildTokens(NOW, -MINUTE, DAY));
    const refresh = vi.fn(async () => {
      throw new SessionExpiredError();
    });
    const manager = new TokenManager(storage, createFakeAuthApi({ refresh }), now);

    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(storage.current()).toBeNull();
  });

  it("keeps the tokens when the refresh fails for another reason (offline)", async () => {
    const storage = createMemoryTokenStorage(buildTokens(NOW, -MINUTE, DAY));
    const refresh = vi.fn(async () => {
      throw new TypeError("Network request failed");
    });
    const manager = new TokenManager(storage, createFakeAuthApi({ refresh }), now);

    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(TypeError);
    expect(storage.current()?.refreshToken).toBe("refresh");
  });

  it("throws SessionExpiredError without calling the server when the refresh token has run out", async () => {
    const refresh = vi.fn();
    const manager = new TokenManager(
      createMemoryTokenStorage(buildTokens(NOW, -DAY, -MINUTE)),
      createFakeAuthApi({ refresh }),
      now,
    );

    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("TokenManager.withAccessToken", () => {
  it("refreshes once and retries when the access token is refused", async () => {
    const storage = createMemoryTokenStorage(buildTokens(NOW, 10 * MINUTE, DAY));
    const refresh = vi.fn(async () => buildTokens(NOW, 15 * MINUTE, DAY, "2"));
    const manager = new TokenManager(storage, createFakeAuthApi({ refresh }), now);
    const request = vi.fn(async (accessToken: string) => {
      if (accessToken === "access-1") {
        throw new AuthApiError(401, "unauthorized");
      }
      return accessToken;
    });

    expect(await manager.withAccessToken(request)).toBe("access-2");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does not retry other failures", async () => {
    const manager = new TokenManager(
      createMemoryTokenStorage(buildTokens(NOW, 10 * MINUTE, DAY)),
      createFakeAuthApi(),
      now,
    );
    const request = vi.fn(async () => {
      throw new AuthApiError(500, "server error");
    });

    await expect(manager.withAccessToken(request)).rejects.toBeInstanceOf(AuthApiError);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("TokenManager.signOut", () => {
  it("forgets the tokens even when revoking fails", async () => {
    const storage = createMemoryTokenStorage(buildTokens(NOW, MINUTE, DAY));
    const revoke = vi.fn(async () => {
      throw new TypeError("Network request failed");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const manager = new TokenManager(storage, createFakeAuthApi({ revoke }), now);

    await manager.signOut();

    expect(revoke).toHaveBeenCalledWith("refresh");
    expect(storage.current()).toBeNull();
    warn.mockRestore();
  });
});
