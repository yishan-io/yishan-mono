import { afterEach, describe, expect, it, vi } from "vitest";

import { MOBILE_AUTH_CODE_TTL_SECONDS, sha256Base64Url } from "@/auth/security";
import { InvalidMobileAuthCodeError } from "@/errors";
import { AuthService } from "@/services/auth-service";
import { UserService } from "@/services/user-service";
import { createSqlStores } from "@/store";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";
import type { ServiceConfig } from "@/types";

const serviceConfig = {
  jwtAccessSecret: "test-access-secret",
  jwtAccessTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  jwtIssuer: "https://api.yishan.test",
  jwtAudience: "api-service",
} as ServiceConfig;

function setup() {
  const stores = createSqlStores(new NodeSqliteDatabase());
  const users = new UserService(stores);
  return { stores, service: new AuthService(stores, serviceConfig, users) };
}

async function seedUser(stores: ReturnType<typeof createSqlStores>) {
  const now = new Date().toISOString();
  await stores.users.createIfAbsent({
    id: "user-1",
    email: "a@x.io",
    name: "A",
    avatarUrl: null,
    createdAt: now,
    updatedAt: now,
  });
}

describe("AuthService", () => {
  it("refresh keeps the refresh token and its expiry and signs for the same user", async () => {
    const { service } = setup();
    const issued = await service.issueApiTokens("user-1");

    const refreshed = await service.refreshApiTokens(issued.refreshToken);

    expect(refreshed).toEqual(
      expect.objectContaining({
        refreshToken: issued.refreshToken,
        refreshTokenExpiresAt: issued.refreshTokenExpiresAt,
      }),
    );
    expect(await service.getUserFromAccessToken(refreshed?.accessToken ?? "")).toEqual({ id: "user-1" });
  });

  it("rejects unknown and revoked refresh tokens", async () => {
    const { service } = setup();
    const issued = await service.issueApiTokens("user-1");

    expect(await service.refreshApiTokens("unknown")).toBeNull();
    await service.revokeApiRefreshToken(issued.refreshToken);
    expect(await service.refreshApiTokens(issued.refreshToken)).toBeNull();
  });

  it("resolves a web session to its user until it is invalidated", async () => {
    const { stores, service } = setup();
    await seedUser(stores);
    const session = await service.createWebSession("user-1", 30);

    expect(await service.getSessionUserByToken(session.token)).toEqual(
      expect.objectContaining({ id: "user-1", email: "a@x.io" }),
    );
    await service.invalidateWebSession(session.token);
    expect(await service.getSessionUserByToken(session.token)).toBeNull();
  });
});

describe("AuthService mobile sign-in code", () => {
  const redirectUri = "yishan://auth/callback";
  const codeVerifier = "v".repeat(43);

  afterEach(() => {
    vi.useRealTimers();
  });

  async function issueCode(service: AuthService) {
    const codeChallenge = await sha256Base64Url(codeVerifier);
    return service.issueMobileAuthCode("user-1", { codeChallenge, redirectUri });
  }

  it("exchanges a code with the matching verifier for tokens of the signed-in user", async () => {
    const { service } = setup();
    const code = await issueCode(service);

    const tokens = await service.exchangeMobileAuthCode({ code, codeVerifier, redirectUri });

    expect(await service.getUserFromAccessToken(tokens.accessToken)).toEqual({ id: "user-1" });
    expect(await service.refreshApiTokens(tokens.refreshToken)).not.toBeNull();
  });

  it("rejects a wrong verifier, a different redirect URI and an access token used as a code", async () => {
    const { service } = setup();
    const code = await issueCode(service);
    const { accessToken } = await service.issueApiTokens("user-1");

    await expect(
      service.exchangeMobileAuthCode({ code, codeVerifier: "w".repeat(43), redirectUri }),
    ).rejects.toBeInstanceOf(InvalidMobileAuthCodeError);
    await expect(
      service.exchangeMobileAuthCode({ code, codeVerifier, redirectUri: "evil://auth/callback" }),
    ).rejects.toBeInstanceOf(InvalidMobileAuthCodeError);
    await expect(
      service.exchangeMobileAuthCode({ code: accessToken, codeVerifier, redirectUri }),
    ).rejects.toBeInstanceOf(InvalidMobileAuthCodeError);
  });

  it("does not accept a code as an access token", async () => {
    const { service } = setup();
    const code = await issueCode(service);

    expect(await service.getUserFromAccessToken(code)).toBeNull();
  });

  it("rejects an expired code", async () => {
    vi.useFakeTimers();
    const { service } = setup();
    const code = await issueCode(service);
    vi.setSystemTime(Date.now() + (MOBILE_AUTH_CODE_TTL_SECONDS + 1) * 1000);

    await expect(service.exchangeMobileAuthCode({ code, codeVerifier, redirectUri })).rejects.toBeInstanceOf(
      InvalidMobileAuthCodeError,
    );
  });
});
