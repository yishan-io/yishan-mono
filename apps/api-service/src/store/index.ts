import { type AuthTokenStore, BlobAuthTokenStore } from "@/store/auth-token-store";
import type { BlobBucket } from "@/store/blob/types";
import { BlobIdentityIndexStore, type IdentityIndexStore } from "@/store/identity-index-store";
import { BlobOrganizationStore, type OrganizationStore } from "@/store/organization-store";
import { SqlAuthTokenStore } from "@/store/sql/auth-token-store";
import { SqlIdentityIndexStore } from "@/store/sql/identity-index-store";
import { SqlOrganizationStore } from "@/store/sql/organization-store";
import { type PushDeviceStore, SqlPushDeviceStore } from "@/store/sql/push-device-store";
import type { SqlDatabase } from "@/store/sql/types";
import { SqlUserStore } from "@/store/sql/user-store";
import { SqlVoiceQuotaStore } from "@/store/sql/voice-quota-store";
import { BlobTokenUsageStore, type TokenUsageStore } from "@/store/token-usage-store";
import { BlobUserStore, type UserStore } from "@/store/user-store";
import { BlobVoiceQuotaStore, type VoiceQuotaStore } from "@/store/voice-quota-store";

export type Stores = {
  users: UserStore;
  identities: IdentityIndexStore;
  authTokens: AuthTokenStore;
  organizations: OrganizationStore;
  voiceQuota: VoiceQuotaStore;
};

/** The stores the services use, on D1: the shared ones plus those that exist only in SQL. */
export type SqlStores = Stores & { pushDevices: PushDeviceStore };

/** The stores the services use, on D1 (or any SqlDatabase). */
export function createSqlStores(db: SqlDatabase, options: { now?: () => Date } = {}): SqlStores {
  return {
    pushDevices: new SqlPushDeviceStore(db),
    users: new SqlUserStore(db),
    identities: new SqlIdentityIndexStore(db),
    authTokens: new SqlAuthTokenStore(db, options.now),
    organizations: new SqlOrganizationStore(db),
    voiceQuota: new SqlVoiceQuotaStore(db),
  };
}

/** The R2 object-store implementation (used before D1; kept, not wired). */
export function createStores(
  bucket: BlobBucket,
  options: { now?: () => Date } = {},
): Stores & { tokenUsage: TokenUsageStore } {
  return {
    users: new BlobUserStore(bucket),
    identities: new BlobIdentityIndexStore(bucket),
    authTokens: new BlobAuthTokenStore(bucket, options.now),
    organizations: new BlobOrganizationStore(bucket),
    voiceQuota: new BlobVoiceQuotaStore(bucket),
    tokenUsage: new BlobTokenUsageStore(bucket),
  };
}

export * from "@/store/blob/cas";
export { MemoryBlobBucket } from "@/store/blob/memory-bucket";
export { R2BlobBucket } from "@/store/blob/r2-bucket";
export { D1SqlDatabase } from "@/store/sql/d1-database";
export type { SqlDatabase } from "@/store/sql/types";
export type { PushDeviceStore } from "@/store/sql/push-device-store";
export type { BlobBucket } from "@/store/blob/types";
export * from "@/store/types";
