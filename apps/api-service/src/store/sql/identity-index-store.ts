import type { IdentityIndexStore } from "@/store/identity-index-store";
import { normalizeEmail } from "@/store/keys";
import type { SqlDatabase } from "@/store/sql/types";

type UserIdRow = { user_id: string };

export class SqlIdentityIndexStore implements IdentityIndexStore {
  constructor(private readonly db: SqlDatabase) {}

  async getUserIdByOAuth(provider: string, providerUserId: string): Promise<string | null> {
    const row = await this.db.first<UserIdRow>(
      "SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_user_id = ?",
      [provider, providerUserId],
    );
    return row?.user_id ?? null;
  }

  async linkOAuthIfAbsent(provider: string, providerUserId: string, userId: string): Promise<string> {
    await this.db.run(
      "INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
      [provider, providerUserId, userId],
    );
    return (await this.getUserIdByOAuth(provider, providerUserId)) ?? userId;
  }

  async getUserIdByEmail(email: string): Promise<string | null> {
    const row = await this.db.first<UserIdRow>("SELECT user_id FROM user_emails WHERE email = ?", [
      normalizeEmail(email),
    ]);
    return row?.user_id ?? null;
  }

  async linkEmailIfAbsent(email: string, userId: string): Promise<string> {
    await this.db.run("INSERT INTO user_emails (email, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING", [
      normalizeEmail(email),
      userId,
    ]);
    return (await this.getUserIdByEmail(email)) ?? userId;
  }
}
