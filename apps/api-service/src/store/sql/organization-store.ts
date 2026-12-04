import { StoreConflictError } from "@/errors";
import { normalizeEmail } from "@/store/keys";
import type { OrganizationStore } from "@/store/organization-store";
import { type SqlDatabase, type SqlStatement, sql } from "@/store/sql/types";
import type {
  OrganizationInviteRecord,
  OrganizationMemberRecord,
  OrganizationMemberRole,
  OrganizationPlan,
  OrganizationRecord,
} from "@/store/types";

type OrgRow = {
  id: string;
  name: string;
  plan: OrganizationPlan;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
  version: number;
};

type MemberRow = {
  organization_id: string;
  user_id: string;
  role: OrganizationMemberRole;
  name: string | null;
  email: string;
  avatar_url: string | null;
  joined_at: string;
};

type InviteRow = {
  id: string;
  organization_id: string;
  email: string;
  role: OrganizationMemberRole;
  invited_by_user_id: string;
  created_at: string;
  expires_at: string;
};

const RETRIES = 5;

function toMember(row: MemberRow): OrganizationMemberRecord {
  return {
    userId: row.user_id,
    role: row.role,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatar_url,
    joinedAt: row.joined_at,
  };
}

function toInvite(row: InviteRow): OrganizationInviteRecord {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    invitedByUserId: row.invited_by_user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

/**
 * Members and invites are rows, so "which orgs is a user in" is a query and the
 * per-user and per-invite index methods of the interface have nothing to keep.
 */
export class SqlOrganizationStore implements OrganizationStore {
  constructor(private readonly db: SqlDatabase) {}

  async get(id: string): Promise<OrganizationRecord | null> {
    return (await this.load([id]))[0]?.org ?? null;
  }

  async create(org: OrganizationRecord): Promise<{ created: boolean; organization: OrganizationRecord }> {
    const existing = await this.get(org.id);
    if (existing) {
      return { created: false, organization: existing };
    }
    try {
      // A plain INSERT: if another create got in first, the whole batch rolls back.
      await this.db.batch([
        sql(
          `INSERT INTO organizations (id, name, plan, created_by_user_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          org.id,
          org.name,
          org.plan,
          org.createdByUserId,
          org.createdAt,
          org.updatedAt,
        ),
        ...this.childInserts(org, "1", []),
      ]);
      return { created: true, organization: org };
    } catch (error) {
      const winner = await this.get(org.id);
      if (!winner) {
        throw error;
      }
      return { created: false, organization: winner };
    }
  }

  /** Compare-and-set on `version`: children are rewritten only if the version bump in the same batch won. */
  async update(
    id: string,
    fn: (org: OrganizationRecord) => OrganizationRecord | undefined,
  ): Promise<OrganizationRecord | null> {
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      const loaded = (await this.load([id]))[0];
      if (!loaded) {
        return null;
      }
      const next = fn(loaded.org);
      if (!next) {
        return loaded.org;
      }
      const won = "(SELECT version FROM organizations WHERE id = ?) = ?";
      const wonParams = [id, loaded.version + 1];
      const [bump] = await this.db.batch([
        sql(
          `UPDATE organizations SET name = ?, plan = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND version = ?`,
          next.name,
          next.plan,
          next.updatedAt,
          id,
          loaded.version,
        ),
        sql(`DELETE FROM organization_members WHERE organization_id = ? AND ${won}`, id, ...wonParams),
        sql(`DELETE FROM organization_invites WHERE organization_id = ? AND ${won}`, id, ...wonParams),
        ...this.childInserts(next, won, wonParams),
      ]);
      if (bump?.changes) {
        return next;
      }
    }
    throw new StoreConflictError(`orgs/${id}`);
  }

  async delete(id: string): Promise<void> {
    // Members and invites go with the org (ON DELETE CASCADE).
    await this.db.batch([
      sql("DELETE FROM organizations WHERE id = ?", id),
      sql("DELETE FROM voice_usage WHERE organization_id = ?", id),
    ]);
  }

  async listOrganizationsForUser(userId: string): Promise<OrganizationRecord[]> {
    const ids = await this.listOrganizationIdsForUser(userId);
    return (await this.load(ids)).map((l) => l.org);
  }

  async listOrganizationIdsForUser(userId: string): Promise<string[]> {
    const rows = await this.db.all<{ organization_id: string }>(
      `SELECT m.organization_id FROM organization_members m JOIN organizations o ON o.id = m.organization_id
       WHERE m.user_id = ? ORDER BY o.created_at, o.id`,
      [userId],
    );
    return rows.map((r) => r.organization_id);
  }

  async addUserOrganization(): Promise<void> {}

  async removeUserOrganization(): Promise<void> {}

  async listInvitedOrganizationIds(email: string): Promise<string[]> {
    const rows = await this.db.all<{ organization_id: string }>(
      "SELECT DISTINCT organization_id FROM organization_invites WHERE email = ? AND expires_at > ?",
      [normalizeEmail(email), new Date().toISOString()],
    );
    return rows.map((r) => r.organization_id);
  }

  async addInvite(): Promise<void> {}

  async removeInvite(): Promise<void> {}

  private childInserts(org: OrganizationRecord, guard: string, guardParams: unknown[]): SqlStatement[] {
    return [
      ...org.members.map((m, i) =>
        sql(
          `INSERT INTO organization_members
           (organization_id, user_id, role, name, email, avatar_url, joined_at, position)
           SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guard}`,
          org.id,
          m.userId,
          m.role,
          m.name,
          m.email,
          m.avatarUrl,
          m.joinedAt,
          i,
          ...guardParams,
        ),
      ),
      ...org.invites.map((inv, i) =>
        sql(
          `INSERT INTO organization_invites
           (id, organization_id, email, role, invited_by_user_id, created_at, expires_at, position)
           SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guard}`,
          inv.id,
          org.id,
          normalizeEmail(inv.email),
          inv.role,
          inv.invitedByUserId,
          inv.createdAt,
          inv.expiresAt,
          i,
          ...guardParams,
        ),
      ),
    ];
  }

  private async load(ids: string[]): Promise<{ org: OrganizationRecord; version: number }[]> {
    if (ids.length === 0) {
      return [];
    }
    const marks = ids.map(() => "?").join(", ");
    const [orgs, members, invites] = await Promise.all([
      this.db.all<OrgRow>(`SELECT * FROM organizations WHERE id IN (${marks})`, ids),
      this.db.all<MemberRow>(
        `SELECT * FROM organization_members WHERE organization_id IN (${marks}) ORDER BY position`,
        ids,
      ),
      this.db.all<InviteRow>(
        `SELECT * FROM organization_invites WHERE organization_id IN (${marks}) ORDER BY position`,
        ids,
      ),
    ]);
    const byId = new Map(orgs.map((o) => [o.id, o]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      if (!row) {
        return [];
      }
      return [
        {
          version: row.version,
          org: {
            id: row.id,
            name: row.name,
            plan: row.plan,
            createdByUserId: row.created_by_user_id,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            members: members.filter((m) => m.organization_id === id).map(toMember),
            invites: invites.filter((inv) => inv.organization_id === id).map(toInvite),
          },
        },
      ];
    });
  }
}
