import { describe, expect, it } from "vitest";

import { StoreConflictError } from "@/errors";
import { createSqlStores } from "@/store";
import { SqlAuthTokenStore } from "@/store/sql/auth-token-store";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";
import type { OrganizationRecord, UserRecord } from "@/store/types";

const NOW = new Date("2026-12-05T00:00:00Z");
const PAST = "2026-11-01T00:00:00.000Z";
const FUTURE = "2026-12-28T00:00:00.000Z";

function setup() {
  const db = new NodeSqliteDatabase();
  return { db, stores: createSqlStores(db, { now: () => NOW }) };
}

const user = (id: string): UserRecord => ({
  id,
  email: `${id}@x.io`,
  name: id,
  avatarUrl: null,
  createdAt: PAST,
  updatedAt: PAST,
});

function org(id: string, memberIds: string[]): OrganizationRecord {
  return {
    id,
    name: id,
    plan: "free",
    createdByUserId: memberIds[0] ?? "u1",
    createdAt: PAST,
    updatedAt: PAST,
    members: memberIds.map((userId, i) => ({
      userId,
      role: i === 0 ? "owner" : "member",
      name: userId,
      email: `${userId}@x.io`,
      avatarUrl: null,
      joinedAt: PAST,
    })),
    invites: [],
  };
}

describe("SqlUserStore", () => {
  it("creates once, updates, and sets the default org only when unset", async () => {
    const { stores } = setup();
    expect((await stores.users.createIfAbsent(user("u1"))).created).toBe(true);
    const again = await stores.users.createIfAbsent({ ...user("u1"), name: "other" });
    expect(again).toEqual({ created: false, user: user("u1") });

    await stores.users.update("u1", (u) => ({ ...u, name: "renamed" }));
    expect((await stores.users.get("u1"))?.name).toBe("renamed");
    expect(await stores.users.update("ghost", (u) => u)).toBeNull();

    expect(await stores.users.setDefaultOrganizationIfUnset("u1", "o1")).toBe("o1");
    expect(await stores.users.setDefaultOrganizationIfUnset("u1", "o2")).toBe("o1");
  });
});

describe("SqlIdentityIndexStore", () => {
  it("first link wins; email is normalized", async () => {
    const { stores } = setup();
    expect(await stores.identities.linkOAuthIfAbsent("github", "1", "u1")).toBe("u1");
    expect(await stores.identities.linkOAuthIfAbsent("github", "1", "u2")).toBe("u1");
    expect(await stores.identities.linkEmailIfAbsent(" A@X.io", "u1")).toBe("u1");
    expect(await stores.identities.getUserIdByEmail("a@x.io")).toBe("u1");
    expect(await stores.identities.getUserIdByOAuth("google", "1")).toBeNull();
  });
});

describe("SqlAuthTokenStore", () => {
  it("rejects expired sessions and revoked refresh tokens, and deletes expired rows", async () => {
    const { db, stores } = setup();
    await stores.authTokens.createSession({
      id: "s1",
      userId: "u1",
      tokenHash: "h1",
      expiresAt: FUTURE,
      createdAt: PAST,
    });
    await stores.authTokens.createSession({
      id: "s2",
      userId: "u1",
      tokenHash: "h2",
      expiresAt: PAST,
      createdAt: PAST,
    });
    expect((await stores.authTokens.getSession("h1"))?.id).toBe("s1");
    expect(await stores.authTokens.getSession("h2")).toBeNull();

    const refresh = {
      id: "r1",
      userId: "u1",
      tokenHash: "rh1",
      expiresAt: FUTURE,
      revokedAt: null,
      replacedByTokenId: null,
      createdAt: PAST,
    };
    await stores.authTokens.createRefresh(refresh);
    expect(await stores.authTokens.getRefresh("rh1")).toEqual(refresh);
    expect((await stores.authTokens.revokeRefresh("rh1", "r2"))?.replacedByTokenId).toBe("r2");
    expect(await stores.authTokens.getRefresh("rh1")).toBeNull();

    await stores.authTokens.createRefresh({ ...refresh, id: "r3", tokenHash: "rh3", expiresAt: PAST });
    expect(await new SqlAuthTokenStore(db, () => NOW).deleteExpired()).toBe(2);
    expect((await stores.authTokens.getSession("h1"))?.id).toBe("s1");
  });
});

describe("SqlOrganizationStore", () => {
  it("round-trips an org with members and invites in order", async () => {
    const { stores } = setup();
    const o = org("o1", ["u1", "u2", "u3"]);
    o.invites.push({
      id: "i1",
      email: "New@X.io",
      role: "member",
      invitedByUserId: "u1",
      createdAt: PAST,
      expiresAt: FUTURE,
    });

    expect((await stores.organizations.create(o)).created).toBe(true);
    expect((await stores.organizations.create(org("o1", ["u9"]))).created).toBe(false);

    const loaded = await stores.organizations.get("o1");
    expect(loaded?.members.map((m) => m.userId)).toEqual(["u1", "u2", "u3"]);
    expect(loaded?.invites.map((i) => i.email)).toEqual(["new@x.io"]);
    expect(await stores.organizations.listInvitedOrganizationIds("NEW@x.io")).toEqual(["o1"]);
  });

  it("lists a user's orgs from membership", async () => {
    const { stores } = setup();
    await stores.organizations.create(org("o1", ["u1", "u2"]));
    await stores.organizations.create(org("o2", ["u2"]));
    expect(await stores.organizations.listOrganizationIdsForUser("u2")).toEqual(["o1", "o2"]);
    expect((await stores.organizations.listOrganizationsForUser("u1")).map((o) => o.id)).toEqual(["o1"]);
  });

  it("update rewrites members, and retries on fresh data when another writer got in first", async () => {
    const { db, stores } = setup();
    await stores.organizations.create(org("o1", ["u1", "u2"]));
    let calls = 0;

    const updated = await stores.organizations.update("o1", (current) => {
      calls += 1;
      if (calls === 1) {
        // Another writer lands between our read and our write.
        void db.run("UPDATE organizations SET plan = 'premium', version = version + 1 WHERE id = 'o1'");
      }
      return { ...current, members: current.members.filter((m) => m.userId !== "u2") };
    });

    expect(calls).toBe(2);
    expect(updated?.plan).toBe("premium");
    const loaded = await stores.organizations.get("o1");
    expect(loaded?.plan).toBe("premium");
    expect(loaded?.members.map((m) => m.userId)).toEqual(["u1"]);
    expect(await stores.organizations.listOrganizationIdsForUser("u2")).toEqual([]);
  });

  it("gives up after repeated conflicts", async () => {
    const { db, stores } = setup();
    await stores.organizations.create(org("o1", ["u1"]));
    await expect(
      stores.organizations.update("o1", (current) => {
        // Bump the version behind the store's back every time.
        db.run("UPDATE organizations SET version = version + 1 WHERE id = 'o1'");
        return { ...current, name: "x" };
      }),
    ).rejects.toBeInstanceOf(StoreConflictError);
  });

  it("delete removes members, invites and voice usage", async () => {
    const { stores, db } = setup();
    await stores.organizations.create(org("o1", ["u1"]));
    await stores.voiceQuota.add({ orgId: "o1" }, "2026-12", 5);
    await stores.voiceQuota.add({ orgId: "o2" }, "2026-12", 5);
    await stores.organizations.delete("o1");
    expect(await stores.organizations.get("o1")).toBeNull();
    expect(await db.all("SELECT * FROM organization_members")).toEqual([]);
    expect(await stores.voiceQuota.get({ orgId: "o2" }, "2026-12")).toEqual({ seconds: 5, requests: 1 });
  });
});

describe("SqlVoiceQuotaStore", () => {
  it("accumulates per scope and raiseTo keeps the max", async () => {
    const { stores } = setup();
    await stores.voiceQuota.add({ orgId: "o1" }, "2026-12", 10);
    await stores.voiceQuota.add({ orgId: "o1" }, "2026-12", 5);
    await stores.voiceQuota.add({ orgId: "o1", userId: "u1" }, "2026-12", 7);
    expect(await stores.voiceQuota.get({ orgId: "o1" }, "2026-12")).toEqual({ seconds: 15, requests: 2 });
    expect(await stores.voiceQuota.get({ orgId: "o1", userId: "u1" }, "2026-12")).toEqual({ seconds: 7, requests: 1 });
    expect(await stores.voiceQuota.raiseTo({ orgId: "o1" }, "2026-12", { seconds: 3, requests: 9 })).toEqual({
      seconds: 15,
      requests: 9,
    });
  });
});
