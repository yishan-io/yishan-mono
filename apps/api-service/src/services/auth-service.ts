import { type OAuthStart, buildAuthorizationUrl, exchangeCodeForProfile } from "@/auth/oauth";
import {
  randomToken,
  sha256Base64Url,
  sha256Hex,
  signAccessToken,
  signMobileAuthCode,
  verifyAccessToken,
  verifyMobileAuthCode,
} from "@/auth/security";
import { InvalidMobileAuthCodeError } from "@/errors";
import { newId } from "@/lib/id";
import type { UserService } from "@/services/user-service";
import type { Stores } from "@/store";
import type { OAuthProfile, OAuthProvider, ServiceConfig } from "@/types";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_TOKEN_SCOPE = "api:read api:write";

export type SessionUser = {
  id: string;
  email?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
};

export type ApiTokens = {
  accessToken: string;
  accessTokenExpiresIn: number;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

export class AuthService {
  constructor(
    private readonly stores: Stores,
    private readonly config: ServiceConfig,
    private readonly userService: UserService,
  ) {}

  // ── OAuth ─────────────────────────────────────────────────────────────────

  /** Builds the authorization URL and PKCE state for an OAuth provider redirect. */
  async buildOAuthAuthorizationUrl(provider: OAuthProvider, callbackBaseUrl: string): Promise<OAuthStart> {
    return buildAuthorizationUrl(provider, this.config, callbackBaseUrl);
  }

  /** Exchanges an OAuth authorization code for a user profile. */
  async exchangeOAuthCodeForProfile(
    provider: OAuthProvider,
    code: string,
    codeVerifier: string,
    callbackBaseUrl: string,
  ): Promise<OAuthProfile> {
    return exchangeCodeForProfile(provider, code, codeVerifier, this.config, callbackBaseUrl);
  }

  async resolveUserIdForOAuthProfile(profile: OAuthProfile): Promise<string> {
    return this.userService.resolveUserIdForOAuthProfile(profile);
  }

  // ── Web session ───────────────────────────────────────────────────────────

  async createWebSession(userId: string, ttlDays: number): Promise<{ token: string; expiresAt: Date }> {
    const token = randomToken(48);
    const tokenHash = await sha256Hex(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlDays * MS_PER_DAY);

    await this.stores.authTokens.createSession({
      id: newId(),
      userId,
      tokenHash,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
    });

    return { token, expiresAt };
  }

  async invalidateWebSession(sessionToken: string): Promise<void> {
    await this.stores.authTokens.deleteSession(await sha256Hex(sessionToken));
  }

  async getSessionUserByToken(sessionToken: string): Promise<SessionUser | null> {
    const session = await this.stores.authTokens.getSession(await sha256Hex(sessionToken));
    if (!session) {
      return null;
    }
    return this.userService.getById(session.userId);
  }

  // ── API tokens ────────────────────────────────────────────────────────────

  async issueApiTokens(userId: string): Promise<ApiTokens> {
    const refresh = await this.createRefreshTokenRecord(userId, this.config.refreshTokenTtlDays);
    return this.buildTokens(userId, refresh.id, refresh.token, refresh.expiresAt);
  }

  async refreshApiTokens(refreshToken: string): Promise<ApiTokens | null> {
    const record = await this.stores.authTokens.getRefresh(await sha256Hex(refreshToken));
    if (!record) {
      return null;
    }

    // Refresh tokens remain valid until their original expiry so a daemon can
    // renew short-lived access tokens without replacing its long-term credential.
    return this.buildTokens(record.userId, record.id, refreshToken, record.expiresAt);
  }

  async revokeApiRefreshToken(refreshToken: string): Promise<void> {
    await this.stores.authTokens.revokeRefresh(await sha256Hex(refreshToken));
  }

  // ── Mobile sign-in ────────────────────────────────────────────────────────

  /** Signs the one-time code the mobile app receives on its deep link after OAuth. */
  async issueMobileAuthCode(userId: string, request: { codeChallenge: string; redirectUri: string }): Promise<string> {
    return signMobileAuthCode(
      {
        sub: userId,
        codeChallenge: request.codeChallenge,
        redirectUri: request.redirectUri,
        iss: this.config.jwtIssuer,
      },
      this.config.jwtAccessSecret,
    );
  }

  /**
   * Exchanges a mobile sign-in code for API tokens. The verifier must hash to the
   * challenge the app sent at the start, and the redirect URI must match.
   */
  async exchangeMobileAuthCode(exchange: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<ApiTokens> {
    const claims = await verifyMobileAuthCode(exchange.code, this.config.jwtAccessSecret, this.config.jwtIssuer);
    if (!claims || claims.redirectUri !== exchange.redirectUri) {
      throw new InvalidMobileAuthCodeError();
    }
    if ((await sha256Base64Url(exchange.codeVerifier)) !== claims.codeChallenge) {
      throw new InvalidMobileAuthCodeError();
    }
    return this.issueApiTokens(claims.sub);
  }

  // ── Access token verification ─────────────────────────────────────────────

  async getUserFromAccessToken(accessToken: string): Promise<SessionUser | null> {
    const claims = await verifyAccessToken(
      accessToken,
      this.config.jwtAccessSecret,
      this.config.jwtIssuer,
      this.config.jwtAudience,
    );

    if (!claims) {
      return null;
    }

    return { id: claims.sub };
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private async buildTokens(
    userId: string,
    refreshTokenId: string,
    refreshToken: string,
    refreshTokenExpiresAt: string,
  ): Promise<ApiTokens> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const accessExp = nowSeconds + this.config.jwtAccessTtlSeconds;
    const accessToken = await signAccessToken(
      {
        sub: userId,
        sid: refreshTokenId,
        scope: DEFAULT_TOKEN_SCOPE,
        iss: this.config.jwtIssuer,
        aud: this.config.jwtAudience,
        iat: nowSeconds,
        exp: accessExp,
      },
      this.config.jwtAccessSecret,
    );

    return {
      accessToken,
      accessTokenExpiresIn: this.config.jwtAccessTtlSeconds,
      accessTokenExpiresAt: new Date(accessExp * 1000).toISOString(),
      refreshToken,
      refreshTokenExpiresAt,
    };
  }

  private async createRefreshTokenRecord(
    userId: string,
    ttlDays: number,
  ): Promise<{ id: string; token: string; expiresAt: string }> {
    const token = randomToken(48);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlDays * MS_PER_DAY).toISOString();
    const id = newId();

    await this.stores.authTokens.createRefresh({
      id,
      userId,
      tokenHash: await sha256Hex(token),
      expiresAt,
      revokedAt: null,
      replacedByTokenId: null,
      createdAt: now.toISOString(),
    });

    return { id, token, expiresAt };
  }
}
