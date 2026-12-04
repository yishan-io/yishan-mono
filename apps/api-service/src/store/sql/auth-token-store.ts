import type { AuthTokenStore } from "@/store/auth-token-store";
import type { SqlDatabase } from "@/store/sql/types";
import type { RefreshTokenRecord, SessionRecord } from "@/store/types";

type SessionRow = { id: string; user_id: string; token_hash: string; expires_at: string; created_at: string };
type RefreshRow = SessionRow & { revoked_at: string | null; replaced_by_token_id: string | null };

function toSession(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function toRefresh(row: RefreshRow): RefreshTokenRecord {
  return { ...toSession(row), revokedAt: row.revoked_at, replacedByTokenId: row.replaced_by_token_id };
}

export class SqlAuthTokenStore implements AuthTokenStore {
  constructor(
    private readonly db: SqlDatabase,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private isExpired(expiresAt: string): boolean {
    return new Date(expiresAt).getTime() <= this.now().getTime();
  }

  async createSession(record: SessionRecord): Promise<SessionRecord> {
    await this.db.run(
      `INSERT INTO sessions (token_hash, id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (token_hash) DO NOTHING`,
      [record.tokenHash, record.id, record.userId, record.expiresAt, record.createdAt],
    );
    const row = await this.db.first<SessionRow>("SELECT * FROM sessions WHERE token_hash = ?", [record.tokenHash]);
    return row ? toSession(row) : record;
  }

  async getSession(tokenHash: string): Promise<SessionRecord | null> {
    const row = await this.db.first<SessionRow>("SELECT * FROM sessions WHERE token_hash = ?", [tokenHash]);
    return row && !this.isExpired(row.expires_at) ? toSession(row) : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.run("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
  }

  async createRefresh(record: RefreshTokenRecord): Promise<RefreshTokenRecord> {
    await this.db.run(
      `INSERT INTO refresh_tokens (token_hash, id, user_id, expires_at, revoked_at, replaced_by_token_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (token_hash) DO NOTHING`,
      [
        record.tokenHash,
        record.id,
        record.userId,
        record.expiresAt,
        record.revokedAt,
        record.replacedByTokenId,
        record.createdAt,
      ],
    );
    return (await this.readRefresh(record.tokenHash)) ?? record;
  }

  async getRefresh(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const record = await this.readRefresh(tokenHash);
    return record && !record.revokedAt && !this.isExpired(record.expiresAt) ? record : null;
  }

  async revokeRefresh(tokenHash: string, replacedByTokenId?: string): Promise<RefreshTokenRecord | null> {
    await this.db.run(
      `UPDATE refresh_tokens SET revoked_at = ?, replaced_by_token_id = COALESCE(?, replaced_by_token_id)
       WHERE token_hash = ? AND revoked_at IS NULL`,
      [this.now().toISOString(), replacedByTokenId ?? null, tokenHash],
    );
    return this.readRefresh(tokenHash);
  }

  /** Deletes expired sessions and refresh tokens; returns how many rows went. */
  async deleteExpired(): Promise<number> {
    const now = this.now().toISOString();
    const [sessions, refresh] = await this.db.batch([
      { sql: "DELETE FROM sessions WHERE expires_at <= ?", params: [now] },
      { sql: "DELETE FROM refresh_tokens WHERE expires_at <= ?", params: [now] },
    ]);
    return (sessions?.changes ?? 0) + (refresh?.changes ?? 0);
  }

  private async readRefresh(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const row = await this.db.first<RefreshRow>("SELECT * FROM refresh_tokens WHERE token_hash = ?", [tokenHash]);
    return row ? toRefresh(row) : null;
  }
}
