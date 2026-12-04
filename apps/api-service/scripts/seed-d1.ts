#!/usr/bin/env bun
/**
 * Prints SQL that seeds one user and their default organization into D1,
 * keeping ids that already exist on clients (the daemon's account dir is
 * named after the user id; local projects carry the organization id).
 *
 * Writes through the SQL stores into an in-memory SQLite database with the
 * same migrations, then prints the rows as INSERT statements:
 *
 *   bun scripts/seed-d1.ts --user-id ... --email ... --org-id ... > seed.sql
 *   wrangler d1 execute yishan --remote --file seed.sql
 *
 * The user is indexed by email only: the first OAuth login finds them by
 * email and links the provider account to the same id.
 *
 * Flags: --user-id --email --name --org-id --org-name --plan (free|pro|premium)
 */
import { parseArgs } from "node:util";

import { createSqlStores } from "../src/store";
import { NodeSqliteDatabase } from "../src/store/sql/node-sqlite-database";
import type { OrganizationPlan } from "../src/store/types";

const TABLES = ["users", "user_emails", "organizations", "organization_members", "organization_invites"];

const { values } = parseArgs({
  options: {
    "user-id": { type: "string" },
    email: { type: "string" },
    name: { type: "string" },
    "org-id": { type: "string" },
    "org-name": { type: "string" },
    plan: { type: "string", default: "free" },
  },
});

function required(name: keyof typeof values): string {
  const value = values[name];
  if (typeof value !== "string" || value.trim() === "") {
    console.error(`missing --${name}`);
    process.exit(2);
  }
  return value.trim();
}

function literal(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "number" || typeof value === "bigint") {
    return String(value);
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

const userId = required("user-id");
const email = required("email");
const orgId = required("org-id");
const name = values.name?.trim() || null;
const orgName = values["org-name"]?.trim() || name || email;
const plan = required("plan") as OrganizationPlan;
if (!["free", "pro", "premium"].includes(plan)) {
  console.error(`invalid --plan ${plan}`);
  process.exit(2);
}

const db = new NodeSqliteDatabase();
const stores = createSqlStores(db);
const now = new Date().toISOString();

await stores.users.createIfAbsent({
  id: userId,
  email,
  name,
  avatarUrl: null,
  defaultOrganizationId: orgId,
  createdAt: now,
  updatedAt: now,
});
await stores.identities.linkEmailIfAbsent(email, userId);
await stores.organizations.create({
  id: orgId,
  name: orgName,
  plan,
  createdByUserId: userId,
  createdAt: now,
  updatedAt: now,
  members: [{ userId, role: "owner", name, email, avatarUrl: null, joinedAt: now }],
  invites: [],
});

for (const table of TABLES) {
  for (const row of await db.all<Record<string, unknown>>(`SELECT * FROM ${table}`)) {
    const columns = Object.keys(row);
    console.log(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((c) => literal(row[c])).join(", ")});`,
    );
  }
}
