import { afterEach, describe, expect, it, vi } from "vitest";

import { app } from "@/app";
import { createServices } from "@/services";
import { createSqlStores } from "@/store";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";
import type { SqlDatabase } from "@/store/sql/types";
import type { ServiceConfig } from "@/types";

const TOKEN = "ExponentPushToken[abc]";

/** The little of a D1 binding that D1SqlDatabase calls, served by node:sqlite. */
function createD1Binding(db: SqlDatabase): D1Database {
  const prepare = (sql: string) => ({
    bind: (...params: unknown[]) => ({
      first: () => db.first(sql, params),
      all: async () => ({ results: await db.all(sql, params) }),
      run: async () => ({ meta: { changes: (await db.run(sql, params)).changes } }),
    }),
  });
  return { prepare, batch: async () => [] } as unknown as D1Database;
}

const ENV_VALUES = {
  APP_BASE_URL: "https://api.yishan.test",
  SESSION_SECRET: "test-session-secret",
  JWT_ACCESS_SECRET: "test-access-secret",
  GOOGLE_CLIENT_ID: "google-id",
  GOOGLE_CLIENT_SECRET: "google-secret",
  GITHUB_CLIENT_ID: "github-id",
  GITHUB_CLIENT_SECRET: "github-secret",
  RESEND_API_KEY: "resend",
  RESEND_FROM_EMAIL: "no-reply@yishan.test",
  OPENROUTER_API_KEY: "openrouter",
};

/** A Worker env on a fresh database, and an access token for user-1. */
async function setup() {
  const db = new NodeSqliteDatabase();
  const stores = createSqlStores(db);
  const config = {
    jwtAccessSecret: ENV_VALUES.JWT_ACCESS_SECRET,
    jwtAccessTtlSeconds: 900,
    refreshTokenTtlDays: 30,
    jwtIssuer: ENV_VALUES.APP_BASE_URL,
    jwtAudience: "api-service",
  } as ServiceConfig;
  const { accessToken } = await createServices({ stores, config }).auth.issueApiTokens("user-1");
  const env = { ...ENV_VALUES, DB: createD1Binding(db) };
  const headers = { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" };
  return { env, headers, stores };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("push routes", () => {
  it("refuses requests without sign-in", async () => {
    const { env } = await setup();
    const response = await app.request(
      "/me/push-devices",
      { method: "PUT", body: JSON.stringify({ token: TOKEN, platform: "ios", language: "en" }) },
      env,
    );
    expect(response.status).toBe(401);
  });

  it("registers and unregisters the caller's phone", async () => {
    const { env, headers, stores } = await setup();
    const body = JSON.stringify({ token: TOKEN, platform: "ios", language: "zh" });
    expect((await app.request("/me/push-devices", { method: "PUT", headers, body }, env)).status).toBe(204);
    expect(await stores.pushDevices.listByUser("user-1")).toMatchObject([{ token: TOKEN, language: "zh" }]);

    const path = `/me/push-devices/${encodeURIComponent(TOKEN)}`;
    expect((await app.request(path, { method: "DELETE", headers }, env)).status).toBe(204);
    expect(await stores.pushDevices.listByUser("user-1")).toEqual([]);
  });

  it("rejects a token that is not an Expo push token", async () => {
    const { env, headers } = await setup();
    const body = JSON.stringify({ token: "not-a-token", platform: "ios", language: "en" });
    expect((await app.request("/me/push-devices", { method: "PUT", headers, body }, env)).status).toBe(400);
  });

  it("sends a notification to the caller's phones, and rejects free text in names", async () => {
    const { env, headers } = await setup();
    const fetchMock = vi.fn(async () => Response.json({ data: [{ status: "ok" }] }));
    vi.stubGlobal("fetch", fetchMock);
    await app.request(
      "/me/push-devices",
      { method: "PUT", headers, body: JSON.stringify({ token: TOKEN, platform: "ios", language: "en" }) },
      env,
    );
    const notification = {
      event: "finished",
      agentKind: "claude",
      workspaceName: "mobile-polish",
      nodeId: "node-1",
      workspaceId: "ws-1",
    };
    const sent = await app.request(
      "/me/push-notifications",
      { method: "POST", headers, body: JSON.stringify(notification) },
      env,
    );
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({ devices: 1, sent: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const multiline = { ...notification, workspaceName: "a\nsecret diff" };
    const refused = await app.request(
      "/me/push-notifications",
      { method: "POST", headers, body: JSON.stringify(multiline) },
      env,
    );
    expect(refused.status).toBe(400);
  });

  it("sends an automation's name only, and refuses free text with it", async () => {
    const { env, headers } = await setup();
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ data: [{ status: "ok" }] }));
    vi.stubGlobal("fetch", fetchMock);
    await app.request(
      "/me/push-devices",
      { method: "PUT", headers, body: JSON.stringify({ token: TOKEN, platform: "ios", language: "zh" }) },
      env,
    );
    const notification = { event: "automation", automationName: "Nightly review", nodeId: "node-1" };
    const sent = await app.request(
      "/me/push-notifications",
      { method: "POST", headers, body: JSON.stringify(notification) },
      env,
    );
    expect(sent.status).toBe(200);
    const [message] = JSON.parse(String(fetchMock.mock.calls[0]?.[1].body));
    expect(message).toMatchObject({
      title: "Nightly review",
      body: "自动化已运行",
      data: { event: "automation", nodeId: "node-1" },
    });

    const withText = { ...notification, automationName: "a\nsecret", body: "secret" };
    const refused = await app.request(
      "/me/push-notifications",
      { method: "POST", headers, body: JSON.stringify(withText) },
      env,
    );
    expect(refused.status).toBe(400);
  });
});
