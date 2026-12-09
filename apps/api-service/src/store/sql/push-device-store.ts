import type { SqlDatabase } from "@/store/sql/types";
import type { PushDeviceRecord } from "@/store/types";

/** Phones that get push notifications (D1 only; the push feature came after the R2 stores). */
export interface PushDeviceStore {
  /** Saves the token for the user, taking it over from whoever had it before. */
  upsert(device: Omit<PushDeviceRecord, "createdAt">): Promise<void>;
  /** Removes the user's token; returns whether there was one. */
  remove(userId: string, token: string): Promise<boolean>;
  /** Removes tokens the push service reports as no longer valid. */
  removeTokens(tokens: string[]): Promise<void>;
  listByUser(userId: string): Promise<PushDeviceRecord[]>;
}

type PushDeviceRow = {
  token: string;
  user_id: string;
  platform: PushDeviceRecord["platform"];
  language: PushDeviceRecord["language"];
  created_at: string;
  updated_at: string;
};

export class SqlPushDeviceStore implements PushDeviceStore {
  constructor(private readonly db: SqlDatabase) {}

  async upsert(device: Omit<PushDeviceRecord, "createdAt">): Promise<void> {
    await this.db.run(
      `INSERT INTO push_devices (token, user_id, platform, language, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform,
         language = excluded.language, updated_at = excluded.updated_at`,
      [device.token, device.userId, device.platform, device.language, device.updatedAt, device.updatedAt],
    );
  }

  async remove(userId: string, token: string): Promise<boolean> {
    const result = await this.db.run("DELETE FROM push_devices WHERE token = ? AND user_id = ?", [token, userId]);
    return result.changes > 0;
  }

  async removeTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    await this.db.run(`DELETE FROM push_devices WHERE token IN (${tokens.map(() => "?").join(", ")})`, tokens);
  }

  async listByUser(userId: string): Promise<PushDeviceRecord[]> {
    const rows = await this.db.all<PushDeviceRow>(
      "SELECT token, user_id, platform, language, created_at, updated_at FROM push_devices WHERE user_id = ?",
      [userId],
    );
    return rows.map((row) => ({
      token: row.token,
      userId: row.user_id,
      platform: row.platform,
      language: row.language,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }
}
