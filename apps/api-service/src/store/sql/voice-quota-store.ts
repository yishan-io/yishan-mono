import type { SqlDatabase } from "@/store/sql/types";
import type { VoiceScope, VoiceUsageRecord } from "@/store/types";
import type { VoiceQuotaStore } from "@/store/voice-quota-store";

export class SqlVoiceQuotaStore implements VoiceQuotaStore {
  constructor(private readonly db: SqlDatabase) {}

  async get(scope: VoiceScope, month: string): Promise<VoiceUsageRecord> {
    const row = await this.db.first<VoiceUsageRecord>(
      "SELECT seconds, requests FROM voice_usage WHERE organization_id = ? AND user_id = ? AND month = ?",
      [scope.orgId, scope.userId ?? "", month],
    );
    return row ?? { seconds: 0, requests: 0 };
  }

  async add(scope: VoiceScope, month: string, seconds: number): Promise<VoiceUsageRecord> {
    await this.db.run(
      `INSERT INTO voice_usage (organization_id, user_id, month, seconds, requests) VALUES (?, ?, ?, ?, 1)
       ON CONFLICT (organization_id, user_id, month)
       DO UPDATE SET seconds = seconds + excluded.seconds, requests = requests + 1`,
      [scope.orgId, scope.userId ?? "", month, seconds],
    );
    return this.get(scope, month);
  }

  async raiseTo(scope: VoiceScope, month: string, usage: VoiceUsageRecord): Promise<VoiceUsageRecord> {
    await this.db.run(
      `INSERT INTO voice_usage (organization_id, user_id, month, seconds, requests) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (organization_id, user_id, month)
       DO UPDATE SET seconds = MAX(seconds, excluded.seconds), requests = MAX(requests, excluded.requests)`,
      [scope.orgId, scope.userId ?? "", month, usage.seconds, usage.requests],
    );
    return this.get(scope, month);
  }
}
