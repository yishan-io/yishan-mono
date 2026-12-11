import { SELF, env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type EventFrame, decodeEventFrame, encodeEventAck } from "./eventProtocol";
import { deriveHookSecret } from "./hookSignature";
import { MAX_HOOK_BODY_BYTES } from "./hooks";
import { type TestSocket, connectDaemon, signTestToken } from "./testSupport";
import app from "./worker";

const HOOK_ID = "h_0123456789abcdef";
const BODY = '{"action":"opened","number":1}';
const GITHUB_HEADERS = {
  "Content-Type": "application/json",
  "X-GitHub-Event": "pull_request",
  "X-GitHub-Delivery": "72d3162e-cc78-11e3-81ab-4c9367dc0958",
  "User-Agent": "GitHub-Hookshot/abc",
};
const textEncoder = new TextEncoder();

// Each test uses its own user id: Durable Objects and rate limits outlive a single test.
function uniqueUser(): string {
  return `user-${crypto.getRandomValues(new Uint32Array(1))[0]}`;
}

async function sign(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, textEncoder.encode(body)));
  return `sha256=${Array.from(mac, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

type Delivery = {
  user: string;
  node?: string;
  hookId?: string;
  body?: string;
  signatureHeader?: string;
  /** Signs for this path instead of the one posted to. */
  signedFor?: { user: string; node: string; hookId: string };
  headers?: Record<string, string>;
};

/** Posts a webhook to /h/<user>/<node>/<hook>, signed with the hook's derived secret. */
async function deliver(delivery: Delivery): Promise<Response> {
  const node = delivery.node ?? "n1";
  const hookId = delivery.hookId ?? HOOK_ID;
  const body = delivery.body ?? BODY;
  const signedFor = delivery.signedFor ?? { user: delivery.user, node, hookId };
  const secret = await deriveHookSecret(env.HOOK_KEY, signedFor.user, signedFor.node, signedFor.hookId);
  const headers: Record<string, string> = { ...GITHUB_HEADERS, ...delivery.headers };
  headers[delivery.signatureHeader ?? "X-Hub-Signature-256"] = await sign(secret, body);
  return SELF.fetch(`http://relay.test/h/${delivery.user}/${node}/${hookId}`, { method: "POST", headers, body });
}

/** Reads the next event frame the daemon receives. */
async function nextEvent(daemon: TestSocket): Promise<EventFrame> {
  const decoded = decodeEventFrame(await daemon.next());
  if (!decoded.ok) {
    throw new Error(`invalid event frame: ${decoded.error}`);
  }
  return decoded.value;
}

async function requestSecret(token: string | null, body: unknown): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return SELF.fetch("http://relay.test/api/v1/me/hooks/secret", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/v1/me/hooks/secret", () => {
  it("returns the hook URL and its derived secret, the same every time", async () => {
    const user = uniqueUser();
    const token = await signTestToken(user);
    const first = await requestSecret(token, { nodeId: "n1", hookId: HOOK_ID });
    expect(first.status).toBe(200);
    const { url, secret } = (await first.json()) as { url: string; secret: string };
    expect(url).toBe(`http://relay.test/h/${user}/n1/${HOOK_ID}`);
    expect(secret).toBe(await deriveHookSecret(env.HOOK_KEY, user, "n1", HOOK_ID));
    const again = (await (await requestSecret(token, { nodeId: "n1", hookId: HOOK_ID })).json()) as { secret: string };
    expect(again.secret).toBe(secret);
    const otherNode = (await (await requestSecret(token, { nodeId: "n2", hookId: HOOK_ID })).json()) as {
      secret: string;
    };
    expect(otherNode.secret).not.toBe(secret);
  });

  it("requires an access token", async () => {
    expect((await requestSecret(null, { nodeId: "n1", hookId: HOOK_ID })).status).toBe(401);
    const legacy = await signTestToken("u1", { type: "relay" });
    expect((await requestSecret(legacy, { nodeId: "n1", hookId: HOOK_ID })).status).toBe(401);
  });

  it.each([{ nodeId: "n1" }, { nodeId: "n1", hookId: "has/slash" }, { nodeId: "", hookId: HOOK_ID }, "x"])(
    "refuses body %j",
    async (body) => {
      expect((await requestSecret(await signTestToken("u1"), body)).status).toBe(400);
    },
  );
});

describe("POST /h/:userId/:nodeId/:hookId", () => {
  it("forwards a signed GitHub delivery and answers once the daemon took it", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const response = deliver({ user });
    const { id, event } = await nextEvent(daemon);
    expect(event).toMatchObject({ hookId: HOOK_ID, source: "github" });
    expect(atob(event.body)).toBe(BODY);
    expect(Object.keys(event.headers).sort()).toEqual([
      "content-type",
      "x-github-delivery",
      "x-github-event",
      "x-hub-signature-256",
    ]);
    daemon.send(encodeEventAck({ id, status: "accepted" }));
    expect((await response).status).toBe(202);
  });

  it("forwards a generic webhook signed with X-Yishan-Signature-256", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const response = deliver({
      user,
      signatureHeader: "X-Yishan-Signature-256",
      headers: { "X-Yishan-Delivery": "d1" },
    });
    const { id, event } = await nextEvent(daemon);
    expect(event.source).toBe("webhook");
    expect(event.headers["x-yishan-delivery"]).toBe("d1");
    daemon.send(encodeEventAck({ id, status: "duplicate" }));
    const answered = await response;
    expect(answered.status).toBe(200);
    expect(await answered.json()).toEqual({ ok: true, duplicate: true });
  });

  it("answers 401 when the daemon rejects the event", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const response = deliver({ user });
    const { id } = await nextEvent(daemon);
    daemon.send(encodeEventAck({ id, status: "rejected", reason: "unknown hook" }));
    expect((await response).status).toBe(401);
  });

  it("answers 503 and keeps nothing when no daemon is online", async () => {
    const user = uniqueUser();
    expect((await deliver({ user })).status).toBe(503);
    const daemon = await connectDaemon(user, "n1");
    expect(await daemon.drain()).toEqual([]);
  });

  it("answers 503 when the daemon does not ack in time", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const response = deliver({ user });
    await nextEvent(daemon);
    const answered = await response;
    expect(answered.status).toBe(503);
    expect(await answered.json()).toEqual({ error: "node did not answer" });
  });

  it("answers 503 when the daemon drops before acking", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const response = deliver({ user });
    await nextEvent(daemon);
    daemon.close();
    const answered = await response;
    expect(answered.status).toBe(503);
    expect(await answered.json()).toEqual({ error: "node offline" });
  });

  it("refuses a missing or wrong signature without waking the daemon", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const url = `http://relay.test/h/${user}/n1/${HOOK_ID}`;
    const unsigned = await SELF.fetch(url, { method: "POST", body: BODY });
    expect(unsigned.status).toBe(401);
    const wrongSignature = `sha256=${"0".repeat(64)}`;
    const tampered = await SELF.fetch(url, {
      method: "POST",
      headers: { "X-Hub-Signature-256": wrongSignature },
      body: BODY,
    });
    expect(tampered.status).toBe(401);
    expect(await daemon.drain()).toEqual([]);
  });

  it.each([
    ["another hook id", { hookId: "h_other" }],
    ["another node", { node: "n2" }],
    ["another user", { user: "someone-else" }],
  ])("refuses a signature made for %s", async (_label, change) => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const signedFor = { user, node: "n1", hookId: HOOK_ID, ...change };
    expect((await deliver({ user, signedFor })).status).toBe(401);
    expect(await daemon.drain()).toEqual([]);
  });

  it("does not let one user's secret sign for another user whose id shares a prefix", async () => {
    // User "<u>" asking for node "x/n1" must not get the secret of user "<u>/x", node "n1".
    const user = uniqueUser();
    const victim = `${user}/x`;
    const attacker = (await (
      await requestSecret(await signTestToken(user), { nodeId: "x/n1", hookId: HOOK_ID })
    ).json()) as { secret: string };
    expect(attacker.secret).not.toBe(await deriveHookSecret(env.HOOK_KEY, victim, "n1", HOOK_ID));
  });

  it("refuses a body above the limit", async () => {
    const body = "a".repeat(MAX_HOOK_BODY_BYTES + 1);
    expect((await deliver({ user: uniqueUser(), body })).status).toBe(413);
  });

  it("answers 404 for a malformed hook id", async () => {
    expect((await deliver({ user: uniqueUser(), hookId: "bad.id" })).status).toBe(404);
  });

  it("rate-limits a node after its budget", async () => {
    const user = uniqueUser();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 61; attempt++) {
      statuses.push((await deliver({ user })).status);
    }
    expect(statuses.slice(0, 60).every((status) => status === 503)).toBe(true);
    expect(statuses[60]).toBe(429);
  });
});

describe("without HOOK_KEY", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["/h/u1/n1/h1", "/api/v1/me/hooks/secret"])("answers 503 on %s and logs the secret's name", async (path) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const token = await signTestToken("u1");
    const request = new Request(`http://relay.test${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "X-Hub-Signature-256": "sha256=00" },
      body: "{}",
    });
    const response = await app.fetch(request, { ...env, HOOK_KEY: "" });
    expect(response.status).toBe(503);
    expect(String(logged.mock.calls[0]?.[0])).toContain("HOOK_KEY");
  });

  it("leaves the relay routes alone", async () => {
    const response = await app.fetch(new Request("http://relay.test/healthz"), { ...env, HOOK_KEY: "" });
    expect(response.status).toBe(200);
  });
});
