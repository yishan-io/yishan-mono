import type { AuthApi } from "@/auth/authApi";
import { isUnauthorizedError } from "@/auth/authApi";
import { SessionExpiredError } from "@/auth/errors";
import type { StoredTokens } from "@/auth/tokens";
import { getErrorMessage } from "@yishan-io/core";

/** Where the tokens are kept: expo-secure-store in the app, memory in tests. */
export type TokenStorage = {
  load(): Promise<StoredTokens | null>;
  save(tokens: StoredTokens): Promise<void>;
  clear(): Promise<void>;
};

/** What the app knows about the stored sign-in when it starts. */
export type StoredSessionState = "signedIn" | "signedOut" | "expired";

/** Refresh the access token when it has less than this left, so it does not expire mid-request. */
export const ACCESS_TOKEN_REFRESH_MARGIN_MS = 60_000;

/**
 * Hands out a valid access token: it refreshes ahead of expiry, runs one refresh at a
 * time, and clears the tokens when the refresh token is no longer valid.
 */
export class TokenManager {
  private refreshInFlight: Promise<StoredTokens> | null = null;

  constructor(
    private readonly storage: TokenStorage,
    private readonly api: AuthApi,
    private readonly now: () => number = Date.now,
  ) {}

  /** Reads the stored tokens; an expired refresh token is cleared and reported as `expired`. */
  async loadSessionState(): Promise<StoredSessionState> {
    const tokens = await this.storage.load();
    if (!tokens) {
      return "signedOut";
    }
    if (this.hasExpired(tokens.refreshTokenExpiresAt, 0)) {
      await this.storage.clear();
      return "expired";
    }
    return "signedIn";
  }

  /** Keeps the tokens of a new sign-in. */
  async saveTokens(tokens: StoredTokens): Promise<void> {
    await this.storage.save(tokens);
  }

  /** Returns an access token that is valid for at least the refresh margin. Throws SessionExpiredError. */
  async getAccessToken(options: { forceRefresh?: boolean } = {}): Promise<string> {
    const tokens = await this.storage.load();
    if (!tokens || this.hasExpired(tokens.refreshTokenExpiresAt, 0)) {
      await this.storage.clear();
      throw new SessionExpiredError();
    }
    if (!options.forceRefresh && !this.hasExpired(tokens.accessTokenExpiresAt, ACCESS_TOKEN_REFRESH_MARGIN_MS)) {
      return tokens.accessToken;
    }
    return (await this.refreshOnce(tokens.refreshToken)).accessToken;
  }

  /** Runs an authorized request; when the access token is refused, refreshes once and retries. */
  async withAccessToken<T>(request: (accessToken: string) => Promise<T>): Promise<T> {
    try {
      return await request(await this.getAccessToken());
    } catch (error) {
      if (!isUnauthorizedError(error)) {
        throw error;
      }
      return request(await this.getAccessToken({ forceRefresh: true }));
    }
  }

  /** Revokes the refresh token when the server is reachable, and always forgets the tokens. */
  async signOut(): Promise<void> {
    const tokens = await this.storage.load();
    await this.storage.clear();
    if (!tokens) {
      return;
    }
    try {
      await this.api.revoke(tokens.refreshToken);
    } catch (error) {
      console.warn(`Revoking the refresh token failed: ${getErrorMessage(error)}`);
    }
  }

  private hasExpired(isoTime: string, marginMs: number): boolean {
    const expiresAt = Date.parse(isoTime);
    return Number.isNaN(expiresAt) || expiresAt - marginMs <= this.now();
  }

  private refreshOnce(refreshToken: string): Promise<StoredTokens> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.refresh(refreshToken).finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  private async refresh(refreshToken: string): Promise<StoredTokens> {
    try {
      const tokens = await this.api.refresh(refreshToken);
      await this.storage.save(tokens);
      return tokens;
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        await this.storage.clear();
      }
      throw error;
    }
  }
}
