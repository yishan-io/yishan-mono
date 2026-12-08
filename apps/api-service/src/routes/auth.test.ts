import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "@/app";
import { sha256Base64Url } from "@/auth/security";
import { NodeSqliteDatabase } from "@/store/sql/node-sqlite-database";
import type { SqlDatabase } from "@/store/sql/types";

const APP_BASE_URL = "https://api.yishan.test";
const MOBILE_REDIRECT_URI = "yishan://auth/callback";
const CLI_REDIRECT_URI = "http://127.0.0.1:53682/callback";
const CODE_VERIFIER = "v".repeat(43);

/** The little of a D1 binding that D1SqlDatabase calls, served by node:sqlite. */
function createD1Binding(db: SqlDatabase): D1Database {
  const prepare = (sql: string) => ({
    bind: (...params: unknown[]) => ({
      sql,
      params,
      first: () => db.first(sql, params),
      all: async () => ({ results: await db.all(sql, params) }),
      run: async () => ({ meta: { changes: (await db.run(sql, params)).changes } }),
    }),
  });
  const batch = async (statements: { sql: string; params: unknown[] }[]) =>
    (await db.batch(statements)).map((r) => ({ meta: { changes: r.changes } }));
  return { prepare, batch } as unknown as D1Database;
}

function createEnv() {
  return {
    DB: createD1Binding(new NodeSqliteDatabase()),
    APP_BASE_URL,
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
}

/** Answers GitHub's token, user and email endpoints for one verified account. */
function stubGithub() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === "https://github.com/login/oauth/access_token") {
        return Response.json({ access_token: "gh-token" });
      }
      if (url === "https://api.github.com/user") {
        return Response.json({ id: 42, name: "Ada", avatar_url: null, email: null });
      }
      if (url === "https://api.github.com/user/emails") {
        return Response.json([{ email: "ada@x.io", verified: true, primary: true }]);
      }
      return new Response("unexpected", { status: 500 });
    }),
  );
}

async function startSignIn(env: ReturnType<typeof createEnv>, query: Record<string, string>) {
  return app.request(`/auth/github?${new URLSearchParams(query)}`, {}, env);
}

/** Starts sign-in, then plays GitHub's redirect back to the callback with the state cookie. */
async function completeSignIn(env: ReturnType<typeof createEnv>, query: Record<string, string>) {
  const started = await startSignIn(env, query);
  expect(started.status).toBe(302);
  const providerState = new URL(started.headers.get("Location") ?? "").searchParams.get("state");
  const cookie = (started.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";
  const callback = await app.request(
    `/auth/github/callback?code=gh-code&state=${providerState}`,
    { headers: { Cookie: cookie } },
    env,
  );
  expect(callback.status).toBe(302);
  return new URL(callback.headers.get("Location") ?? "");
}

async function mobileStartQuery(state = "app-state") {
  return {
    mode: "mobile",
    redirect_uri: MOBILE_REDIRECT_URI,
    state,
    code_challenge: await sha256Base64Url(CODE_VERIFIER),
    code_challenge_method: "S256",
  };
}

describe("auth routes", () => {
  let env: ReturnType<typeof createEnv>;

  beforeEach(() => {
    env = createEnv();
    stubGithub();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("CLI and desktop (loopback) sign-in", () => {
    it("redirects tokens to the loopback server with the CLI state", async () => {
      const location = await completeSignIn(env, { mode: "cli", redirect_uri: CLI_REDIRECT_URI, state: "cli-state" });

      expect(`${location.origin}${location.pathname}`).toBe(CLI_REDIRECT_URI);
      expect(location.searchParams.get("state")).toBe("cli-state");
      expect(location.searchParams.get("tokenType")).toBe("Bearer");
      const refreshed = await app.request(
        "/auth/refresh",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: location.searchParams.get("refreshToken") }),
        },
        env,
      );
      expect(refreshed.status).toBe(200);
    });

    it("rejects a non-loopback redirect", async () => {
      const response = await startSignIn(env, { mode: "cli", redirect_uri: MOBILE_REDIRECT_URI, state: "s" });

      expect(response.status).toBe(400);
    });
  });

  describe("mobile sign-in", () => {
    it("returns a code on the app link and exchanges it with the PKCE verifier", async () => {
      const location = await completeSignIn(env, await mobileStartQuery());

      expect(`${location.protocol}//${location.host}${location.pathname}`).toBe(MOBILE_REDIRECT_URI);
      expect(location.searchParams.get("state")).toBe("app-state");
      expect(location.searchParams.has("accessToken")).toBe(false);
      expect(location.searchParams.has("refreshToken")).toBe(false);

      const exchanged = await app.request(
        "/auth/mobile/token",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: location.searchParams.get("code"),
            codeVerifier: CODE_VERIFIER,
            redirectUri: MOBILE_REDIRECT_URI,
          }),
        },
        env,
      );
      expect(exchanged.status).toBe(200);
      const tokens = (await exchanged.json()) as { tokenType: string; accessToken: string };
      expect(tokens.tokenType).toBe("Bearer");

      const me = await app.request("/me", { headers: { Authorization: `Bearer ${tokens.accessToken}` } }, env);
      expect(((await me.json()) as { user: { email: string } }).user.email).toBe("ada@x.io");
    });

    it("rejects the exchange with a wrong verifier", async () => {
      const location = await completeSignIn(env, await mobileStartQuery());

      const exchanged = await app.request(
        "/auth/mobile/token",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: location.searchParams.get("code"),
            codeVerifier: "w".repeat(43),
            redirectUri: MOBILE_REDIRECT_URI,
          }),
        },
        env,
      );
      expect(exchanged.status).toBe(400);
      expect(((await exchanged.json()) as { code: string }).code).toBe("INVALID_MOBILE_AUTH_CODE");
    });

    it.each([
      ["no PKCE challenge", { code_challenge: undefined }],
      ["a plain challenge method", { code_challenge_method: "plain" }],
      ["no state", { state: undefined }],
      ["another app's scheme", { redirect_uri: "other://auth/callback" }],
      ["a web redirect", { redirect_uri: "https://evil.example/callback" }],
    ])("refuses to start with %s", async (_name, override: Record<string, string | undefined>) => {
      const query = Object.fromEntries(
        Object.entries({ ...(await mobileStartQuery()), ...override }).filter(
          (entry): entry is [string, string] => entry[1] !== undefined,
        ),
      );

      const response = await startSignIn(env, query);

      expect(response.status).toBe(400);
      expect(((await response.json()) as { code: string }).code).toBe("INVALID_MOBILE_AUTH_REQUEST");
    });
  });
});
