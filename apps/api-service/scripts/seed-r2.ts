#!/usr/bin/env bun
/**
 * Seeds one user and their default organization into the R2 object store,
 * keeping ids that already exist on clients (the daemon's account dir is
 * named after the user id; local projects carry the organization id).
 *
 * Writes through the store layer into an in-memory bucket, then dumps every
 * object as a file under --out, named by its key. Upload them with
 * `wrangler r2 object put <bucket>/<key> --file <file> --remote`.
 *
 * The user is indexed by email only: the first OAuth login finds them by
 * email and links the provider account to the same id.
 *
 * Flags: --user-id --email --name --org-id --org-name --plan (free|pro|premium) --out
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

import { createStores } from "../src/store";
import { MemoryBlobBucket } from "../src/store/blob/memory-bucket";
import type { OrganizationPlan } from "../src/store/types";

const { values } = parseArgs({
  options: {
    "user-id": { type: "string" },
    email: { type: "string" },
    name: { type: "string" },
    "org-id": { type: "string" },
    "org-name": { type: "string" },
    plan: { type: "string", default: "free" },
    out: { type: "string" },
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

const userId = required("user-id");
const email = required("email");
const orgId = required("org-id");
const out = required("out");
const name = values.name?.trim() || null;
const orgName = values["org-name"]?.trim() || name || email;
const plan = required("plan") as OrganizationPlan;
if (!["free", "pro", "premium"].includes(plan)) {
  console.error(`invalid --plan ${plan}`);
  process.exit(2);
}

const bucket = new MemoryBlobBucket();
const stores = createStores(bucket);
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
await stores.organizations.addUserOrganization(userId, orgId);

for (const key of bucket.keys()) {
  const file = join(out, key);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify((await bucket.get(key))?.value));
  console.log(key);
}
