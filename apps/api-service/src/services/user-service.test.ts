import { describe, expect, it } from "vitest";

import { OrganizationService } from "@/services/organization-service";
import { UserService } from "@/services/user-service";
import { createSqlStores } from "@/store";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";
import type { OAuthProfile } from "@/types";

function setup() {
  const stores = createSqlStores(new NodeSqliteDatabase());
  const users = new UserService(stores);
  const organizations = new OrganizationService(stores);
  users.setOrganizationService(organizations);
  return { stores, users, organizations };
}

const github: OAuthProfile = {
  provider: "github",
  providerUserId: "gh-1",
  email: "A@X.io",
  emailVerified: true,
  name: "A",
  avatarUrl: null,
};

describe("UserService.resolveUserIdForOAuthProfile", () => {
  it("creates the user once and gives them one default organization", async () => {
    const { stores, users, organizations } = setup();

    const first = await users.resolveUserIdForOAuthProfile(github);
    const second = await users.resolveUserIdForOAuthProfile(github);

    expect(second).toBe(first);
    const orgs = await organizations.getOrganizationsForUser(first);
    expect(orgs).toHaveLength(1);
    expect(orgs[0]?.members).toEqual([expect.objectContaining({ userId: first, role: "owner" })]);
    expect((await stores.users.get(first))?.defaultOrganizationId).toBe(orgs[0]?.id);
  });

  it("keeps the user id when the same email signs in with another provider", async () => {
    const { users } = setup();
    const first = await users.resolveUserIdForOAuthProfile(github);

    const google = await users.resolveUserIdForOAuthProfile({
      ...github,
      provider: "google",
      providerUserId: "g-1",
      email: "a@x.io",
    });

    expect(google).toBe(first);
  });

  it("keeps a seeded user's id and organization (found by email, no OAuth link yet)", async () => {
    const { stores, users, organizations } = setup();
    const now = new Date().toISOString();
    await stores.users.createIfAbsent({
      id: "seeded",
      email: "a@x.io",
      name: "A",
      avatarUrl: null,
      defaultOrganizationId: "org-old",
      createdAt: now,
      updatedAt: now,
    });
    await stores.identities.linkEmailIfAbsent("a@x.io", "seeded");
    await stores.organizations.create({
      id: "org-old",
      name: "Old",
      plan: "pro",
      createdByUserId: "seeded",
      createdAt: now,
      updatedAt: now,
      members: [{ userId: "seeded", role: "owner", name: "A", email: "a@x.io", avatarUrl: null, joinedAt: now }],
      invites: [],
    });
    await stores.organizations.addUserOrganization("seeded", "org-old");

    expect(await users.resolveUserIdForOAuthProfile(github)).toBe("seeded");
    expect((await organizations.getOrganizationsForUser("seeded")).map((o) => o.id)).toEqual(["org-old"]);
  });

  it("refreshes name and avatar on later logins", async () => {
    const { users } = setup();
    const id = await users.resolveUserIdForOAuthProfile(github);

    await users.resolveUserIdForOAuthProfile({ ...github, name: "B", avatarUrl: "https://a/b.png" });

    expect(await users.getById(id)).toEqual({ id, email: "A@X.io", name: "B", avatarUrl: "https://a/b.png" });
  });
});
