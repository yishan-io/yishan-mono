import { StoreConflictError } from "@/errors";
import type { SqlDatabase } from "@/store/sql/types";
import type { UserRecord } from "@/store/types";
import type { UserStore } from "@/store/user-store";

type UserRow = {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  default_organization_id: string | null;
  created_at: string;
  updated_at: string;
  version: number;
};

const RETRIES = 5;

function toRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    ...(row.default_organization_id ? { defaultOrganizationId: row.default_organization_id } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqlUserStore implements UserStore {
  constructor(private readonly db: SqlDatabase) {}

  async get(id: string): Promise<UserRecord | null> {
    const row = await this.db.first<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
    return row ? toRecord(row) : null;
  }

  async createIfAbsent(user: UserRecord): Promise<{ created: boolean; user: UserRecord }> {
    const { changes } = await this.db.run(
      `INSERT INTO users (id, email, name, avatar_url, default_organization_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [
        user.id,
        user.email,
        user.name,
        user.avatarUrl,
        user.defaultOrganizationId ?? null,
        user.createdAt,
        user.updatedAt,
      ],
    );
    if (changes > 0) {
      return { created: true, user };
    }
    const existing = await this.get(user.id);
    if (!existing) {
      throw new StoreConflictError(`users/${user.id}`);
    }
    return { created: false, user: existing };
  }

  /** Compare-and-set on `version`; retries when another writer got there first. */
  async update(id: string, fn: (user: UserRecord) => UserRecord | undefined): Promise<UserRecord | null> {
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      const row = await this.db.first<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
      if (!row) {
        return null;
      }
      const current = toRecord(row);
      const next = fn(current);
      if (!next) {
        return current;
      }
      const { changes } = await this.db.run(
        `UPDATE users SET email = ?, name = ?, avatar_url = ?, default_organization_id = ?, updated_at = ?,
         version = version + 1 WHERE id = ? AND version = ?`,
        [next.email, next.name, next.avatarUrl, next.defaultOrganizationId ?? null, next.updatedAt, id, row.version],
      );
      if (changes > 0) {
        return next;
      }
    }
    throw new StoreConflictError(`users/${id}`);
  }

  async setDefaultOrganizationIfUnset(id: string, orgId: string): Promise<string | null> {
    await this.db.run(
      `UPDATE users SET default_organization_id = ?, updated_at = ?, version = version + 1
       WHERE id = ? AND default_organization_id IS NULL`,
      [orgId, new Date().toISOString(), id],
    );
    return (await this.get(id))?.defaultOrganizationId ?? null;
  }
}
