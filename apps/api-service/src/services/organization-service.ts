import {
  InvalidOrganizationMembersError,
  OrganizationDefaultDeleteNotAllowedError,
  OrganizationLastOwnerLeaveError,
  OrganizationMemberNotFoundError,
  OrganizationMembershipRequiredError,
  OrganizationNotFoundError,
  OrganizationOwnerRequiredError,
} from "@/errors";
import { newId } from "@/lib/id";
import type { Stores } from "@/store";
import type {
  OrganizationMemberRecord,
  OrganizationMemberRole,
  OrganizationPlan,
  OrganizationRecord,
  UserRecord,
} from "@/store/types";

export type OrganizationMemberView = {
  userId: string;
  role: OrganizationMemberRole;
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

export type OrganizationView = {
  id: string;
  name: string;
  plan: OrganizationPlan;
  createdAt: string;
  updatedAt: string;
  members: OrganizationMemberView[];
};

function toMemberView(member: OrganizationMemberRecord): OrganizationMemberView {
  return {
    userId: member.userId,
    role: member.role,
    email: member.email,
    name: member.name,
    avatarUrl: member.avatarUrl,
  };
}

function toView(org: OrganizationRecord): OrganizationView {
  return {
    id: org.id,
    name: org.name,
    plan: org.plan,
    createdAt: org.createdAt,
    updatedAt: org.updatedAt,
    members: org.members.map(toMemberView),
  };
}

function toMember(user: UserRecord, role: OrganizationMemberRole, joinedAt: string): OrganizationMemberRecord {
  return { userId: user.id, role, name: user.name, email: user.email, avatarUrl: user.avatarUrl, joinedAt };
}

export class OrganizationService {
  constructor(private readonly stores: Stores) {}

  async getMembershipRole(input: { organizationId: string; userId: string }): Promise<OrganizationMemberRole | null> {
    const org = await this.stores.organizations.get(input.organizationId);
    return org?.members.find((m) => m.userId === input.userId)?.role ?? null;
  }

  async getOrganizationsForUser(userId: string): Promise<OrganizationView[]> {
    return (await this.stores.organizations.listOrganizationsForUser(userId)).map(toView);
  }

  async listOrganizationMembers(input: {
    organizationId: string;
    actorUserId: string;
  }): Promise<OrganizationMemberView[]> {
    const org = await this.requireMemberOrg(input.organizationId, input.actorUserId);
    return org.members.map(toMemberView);
  }

  async createOrganization(input: {
    name: string;
    actorUserId: string;
    memberUserIds: string[];
  }): Promise<OrganizationView> {
    const userIds = Array.from(new Set([input.actorUserId, ...input.memberUserIds]));
    const users = await Promise.all(userIds.map((id) => this.stores.users.get(id)));
    const missing = userIds.filter((_, i) => !users[i]);
    if (missing.length > 0) {
      throw new InvalidOrganizationMembersError(missing);
    }

    const now = new Date().toISOString();
    const org: OrganizationRecord = {
      id: newId(),
      name: input.name,
      plan: "free",
      createdByUserId: input.actorUserId,
      createdAt: now,
      updatedAt: now,
      members: (users as UserRecord[]).map((u) => toMember(u, u.id === input.actorUserId ? "owner" : "member", now)),
      invites: [],
    };

    // Primary object first, then the per-user indexes (plan §5.1).
    await this.stores.organizations.create(org);
    await Promise.all(userIds.map((id) => this.stores.organizations.addUserOrganization(id, org.id)));
    return toView(org);
  }

  /**
   * Makes sure the user has a default organization, creating one named after
   * the user when unset. If two logins race, the first written default wins
   * and the extra org is deleted.
   */
  async ensureDefaultOrganization(userId: string): Promise<string | null> {
    const user = await this.stores.users.get(userId);
    if (!user) {
      return null;
    }
    if (user.defaultOrganizationId) {
      return user.defaultOrganizationId;
    }

    const existing = await this.stores.organizations.listOrganizationIdsForUser(userId);
    if (existing[0]) {
      return this.stores.users.setDefaultOrganizationIfUnset(userId, existing[0]);
    }

    const created = await this.createOrganization({
      name: user.name ?? user.email,
      actorUserId: userId,
      memberUserIds: [],
    });
    const winner = await this.stores.users.setDefaultOrganizationIfUnset(userId, created.id);
    if (winner !== created.id) {
      await this.stores.organizations.delete(created.id);
    }
    return winner;
  }

  async deleteOrganization(input: { organizationId: string; actorUserId: string }): Promise<void> {
    const org = await this.requireMemberOrg(input.organizationId, input.actorUserId);
    if (org.members.find((m) => m.userId === input.actorUserId)?.role !== "owner") {
      throw new OrganizationOwnerRequiredError();
    }
    const actor = await this.stores.users.get(input.actorUserId);
    if (actor?.defaultOrganizationId === input.organizationId) {
      throw new OrganizationDefaultDeleteNotAllowedError(input.organizationId);
    }
    await this.stores.organizations.delete(input.organizationId);
  }

  async leaveOrganization(input: { organizationId: string; actorUserId: string }): Promise<void> {
    await this.requireMemberOrg(input.organizationId, input.actorUserId);
    await this.stores.organizations.update(input.organizationId, (org) => {
      const actor = org.members.find((m) => m.userId === input.actorUserId);
      if (!actor) {
        throw new OrganizationMemberNotFoundError(input.actorUserId);
      }
      // Owner is only assigned at creation, so an owner with other members is the sole owner.
      if (actor.role === "owner" && org.members.some((m) => m.userId !== input.actorUserId)) {
        throw new OrganizationLastOwnerLeaveError();
      }
      return {
        ...org,
        members: org.members.filter((m) => m.userId !== input.actorUserId),
        updatedAt: new Date().toISOString(),
      };
    });
    await this.stores.organizations.removeUserOrganization(input.actorUserId, input.organizationId);
  }

  private async requireMemberOrg(organizationId: string, userId: string): Promise<OrganizationRecord> {
    const org = await this.stores.organizations.get(organizationId);
    if (!org) {
      throw new OrganizationNotFoundError(organizationId);
    }
    if (!org.members.some((m) => m.userId === userId)) {
      throw new OrganizationMembershipRequiredError();
    }
    return org;
  }
}
