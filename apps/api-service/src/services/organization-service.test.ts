import { describe, expect, it } from "vitest";

import {
  InvalidOrganizationMembersError,
  OrganizationDefaultDeleteNotAllowedError,
  OrganizationLastOwnerLeaveError,
  OrganizationMembershipRequiredError,
  OrganizationOwnerRequiredError,
} from "@/errors";
import { OrganizationService } from "@/services/organization-service";
import { createSqlStores } from "@/store";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";

async function setup(userIds = ["u1", "u2"]) {
  const stores = createSqlStores(new NodeSqliteDatabase());
  const now = new Date().toISOString();
  for (const id of userIds) {
    await stores.users.createIfAbsent({
      id,
      email: `${id}@x.io`,
      name: id,
      avatarUrl: null,
      createdAt: now,
      updatedAt: now,
    });
  }
  return { stores, service: new OrganizationService(stores) };
}

describe("OrganizationService", () => {
  it("creates an org with the actor as owner and indexes it for every member", async () => {
    const { service } = await setup();

    const org = await service.createOrganization({ name: "Team", actorUserId: "u1", memberUserIds: ["u2"] });

    expect(org.plan).toBe("free");
    expect(org.members.map((m) => [m.userId, m.role])).toEqual([
      ["u1", "owner"],
      ["u2", "member"],
    ]);
    expect((await service.getOrganizationsForUser("u2")).map((o) => o.id)).toEqual([org.id]);
    expect(await service.getMembershipRole({ organizationId: org.id, userId: "u2" })).toBe("member");
    expect(await service.getMembershipRole({ organizationId: org.id, userId: "u3" })).toBeNull();
  });

  it("rejects unknown member users", async () => {
    const { service } = await setup();
    await expect(
      service.createOrganization({ name: "Team", actorUserId: "u1", memberUserIds: ["ghost"] }),
    ).rejects.toBeInstanceOf(InvalidOrganizationMembersError);
  });

  it("ensureDefaultOrganization creates one org once, or adopts an existing one", async () => {
    const { stores, service } = await setup();

    const first = await service.ensureDefaultOrganization("u1");
    expect(await service.ensureDefaultOrganization("u1")).toBe(first);
    expect(await service.getOrganizationsForUser("u1")).toHaveLength(1);

    const team = await service.createOrganization({ name: "Team", actorUserId: "u2", memberUserIds: [] });
    expect(await service.ensureDefaultOrganization("u2")).toBe(team.id);
    expect((await stores.users.get("u2"))?.defaultOrganizationId).toBe(team.id);
  });

  it("only the owner deletes, and never the default org", async () => {
    const { service } = await setup();
    const defaultOrgId = await service.ensureDefaultOrganization("u1");
    const team = await service.createOrganization({ name: "Team", actorUserId: "u1", memberUserIds: ["u2"] });

    await expect(service.deleteOrganization({ organizationId: team.id, actorUserId: "u2" })).rejects.toBeInstanceOf(
      OrganizationOwnerRequiredError,
    );
    await expect(
      service.deleteOrganization({ organizationId: defaultOrgId ?? "", actorUserId: "u1" }),
    ).rejects.toBeInstanceOf(OrganizationDefaultDeleteNotAllowedError);

    await service.deleteOrganization({ organizationId: team.id, actorUserId: "u1" });
    expect((await service.getOrganizationsForUser("u2")).map((o) => o.id)).toEqual([]);
  });

  it("members can leave; the owner cannot leave while others remain", async () => {
    const { service } = await setup();
    const team = await service.createOrganization({ name: "Team", actorUserId: "u1", memberUserIds: ["u2"] });

    await expect(service.leaveOrganization({ organizationId: team.id, actorUserId: "u1" })).rejects.toBeInstanceOf(
      OrganizationLastOwnerLeaveError,
    );
    await service.leaveOrganization({ organizationId: team.id, actorUserId: "u2" });

    expect(await service.getOrganizationsForUser("u2")).toEqual([]);
    await expect(
      service.listOrganizationMembers({ organizationId: team.id, actorUserId: "u2" }),
    ).rejects.toBeInstanceOf(OrganizationMembershipRequiredError);
    expect((await service.listOrganizationMembers({ organizationId: team.id, actorUserId: "u1" })).length).toBe(1);
  });
});
