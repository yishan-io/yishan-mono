// Webhook ingress: verify, then forward to the hook's node. The relay keeps
// no hooks and no events. A hook's secret is derived from HOOK_KEY and its
// path (hookSignature.ts); the daemon keeps its own copy, verifies again and
// decides what to do. With no daemon to take the event, the sender gets 503.

import { type Context, Hono } from "hono";
import { checkRequestToken } from "./auth";
import type { RelayEnv } from "./env";
import type { HookEvent } from "./eventProtocol";
import { deriveHookSecret, signedSourceOf, verifySignature } from "./hookSignature";
import type { EventDelivery } from "./nodeSession";
import { MAX_CLIENT_FRAME_BYTES } from "./protocol";
import { nodeSessionStub } from "./stubs";

type HooksContext = Context<{ Bindings: RelayEnv }>;

/** Largest webhook body the relay forwards; GitHub's usual payloads are far below it. */
export const MAX_HOOK_BODY_BYTES = MAX_CLIENT_FRAME_BYTES;
/** How long the relay waits for the daemon's ack; GitHub gives up after 10 s. */
export const DEFAULT_EVENT_ACK_TIMEOUT_MS = 8000;
/** Path of the ingress; also the prefix of the URL the secret endpoint returns. */
export const HOOK_PATH_PREFIX = "/h";
/** Request headers forwarded to the daemon; everything else is dropped. */
export const FORWARDED_HEADERS = [
  "content-type",
  "x-github-delivery",
  "x-github-event",
  "x-github-hook-id",
  "x-hub-signature-256",
  "x-yishan-delivery",
  "x-yishan-event",
  "x-yishan-signature-256",
] as const;

const MAX_PATH_ID_LENGTH = 128;
const MAX_HOOK_ID_LENGTH = 64;
const MAX_HEADER_VALUE_LENGTH = 512;
const PATH_ID_PATTERN = /^[!-~]+$/;
const HOOK_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const BASE64_CHUNK_BYTES = 0x8000;
const MISSING_HOOK_KEY_ERROR = "HOOK_KEY not set";
const MISCONFIGURED = "relay misconfigured";

/** The daemon's endpoint for a hook's secret; needs a user access token. */
export const HOOK_SECRET_PATH = "/api/v1/me/hooks/secret";

const hooks = new Hono<{ Bindings: RelayEnv }>();

// Without HOOK_KEY no secret can be derived; say so in the log instead of
// answering 401 as if every signature were wrong. Scoped to the hook paths:
// this app is mounted at the root next to the relay routes.
for (const path of [HOOK_SECRET_PATH, `${HOOK_PATH_PREFIX}/*`]) {
  hooks.use(path, async (c, next) => {
    if (typeof c.env.HOOK_KEY === "string" && c.env.HOOK_KEY.trim() !== "") {
      await next();
      return;
    }
    console.error(`${MISCONFIGURED}: ${MISSING_HOOK_KEY_ERROR}; set it with wrangler secret put HOOK_KEY`);
    return c.json({ error: MISCONFIGURED }, 503);
  });
}

// The daemon asks for the secret of a hook id it generated, for one of its
// user's nodes. Nothing is stored: the same request always gets the same secret.
hooks.post(HOOK_SECRET_PATH, async (c) => {
  const check = await checkRequestToken(c.req.raw, c.env);
  if (check.kind !== "access") {
    return c.json({ error: "unauthorized" }, 401);
  }
  const target = await hookTargetOf(c);
  if (!target) {
    return c.json({ error: "nodeId and hookId (1-64 of A-Z a-z 0-9 _ -) are required" }, 400);
  }
  const { nodeId, hookId } = target;
  const secret = await deriveHookSecret(c.env.HOOK_KEY, check.userId, nodeId, hookId);
  return c.json({ url: hookUrl(c, check.userId, nodeId, hookId), secret });
});

hooks.post(`${HOOK_PATH_PREFIX}/:userId/:nodeId/:hookId`, async (c) => {
  const { userId, nodeId, hookId } = c.req.param();
  if (!isPathId(userId, MAX_PATH_ID_LENGTH) || !isPathId(nodeId, MAX_PATH_ID_LENGTH) || !isHookId(hookId)) {
    return c.json({ error: "not found" }, 404);
  }
  const signed = signedSourceOf(c.req.raw.headers);
  if (!signed) {
    return c.json({ error: "missing signature" }, 401);
  }
  if (Number(c.req.header("content-length") ?? 0) > MAX_HOOK_BODY_BYTES) {
    return c.json({ error: "body too large" }, 413);
  }
  const body = await c.req.arrayBuffer();
  if (body.byteLength > MAX_HOOK_BODY_BYTES) {
    return c.json({ error: "body too large" }, 413);
  }
  const secret = await deriveHookSecret(c.env.HOOK_KEY, userId, nodeId, hookId);
  if (!(await verifySignature(secret, body, signed.signature))) {
    return c.json({ error: "bad signature" }, 401);
  }
  // After the signature, so nobody without the secret can use up a node's budget.
  const { success } = await c.env.HOOK_RATE_LIMITER.limit({ key: `${userId}/${nodeId}` });
  if (!success) {
    return c.json({ error: "rate limited" }, 429);
  }
  const event: HookEvent = {
    hookId,
    source: signed.source,
    receivedAt: new Date().toISOString(),
    headers: forwardedHeaders(c.req.raw.headers),
    body: toBase64(body),
  };
  const delivery = await nodeSessionStub(c.env, userId, nodeId).deliverEvent(event, ackTimeoutMs(c.env));
  return respond(c, delivery);
});

function respond(c: HooksContext, delivery: EventDelivery): Response {
  switch (delivery.status) {
    case "accepted":
      return c.json({ ok: true }, 202);
    case "duplicate":
      return c.json({ ok: true, duplicate: true }, 200);
    case "rejected":
      return c.json({ error: "rejected by node" }, 401);
    case "offline":
      return c.json({ error: "node offline" }, 503);
    case "timeout":
      return c.json({ error: "node did not answer" }, 503);
  }
}

async function hookTargetOf(c: HooksContext): Promise<{ nodeId: string; hookId: string } | null> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { nodeId, hookId } = body as Record<string, unknown>;
  if (typeof nodeId !== "string" || !isPathId(nodeId, MAX_PATH_ID_LENGTH) || typeof hookId !== "string") {
    return null;
  }
  return isHookId(hookId) ? { nodeId, hookId } : null;
}

/** The public URL of a hook, on the relay address the daemon asked (relay.yishan.io, or a self-hosted relay). */
function hookUrl(c: HooksContext, userId: string, nodeId: string, hookId: string): string {
  const path = [userId, nodeId, hookId].map(encodeURIComponent).join("/");
  return `${new URL(c.req.url).origin}${HOOK_PATH_PREFIX}/${path}`;
}

function isPathId(value: string, maxLength: number): boolean {
  return value.length > 0 && value.length <= maxLength && PATH_ID_PATTERN.test(value);
}

function isHookId(value: string): boolean {
  return isPathId(value, MAX_HOOK_ID_LENGTH) && HOOK_ID_PATTERN.test(value);
}

function forwardedHeaders(headers: Headers): Record<string, string> {
  const forwarded: Record<string, string> = {};
  for (const name of FORWARDED_HEADERS) {
    const value = headers.get(name);
    if (value !== null) {
      forwarded[name] = value.slice(0, MAX_HEADER_VALUE_LENGTH);
    }
  }
  return forwarded;
}

function ackTimeoutMs(env: RelayEnv): number {
  const configured = Number(env.EVENT_ACK_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_EVENT_ACK_TIMEOUT_MS;
}

function toBase64(body: ArrayBuffer): string {
  const bytes = new Uint8Array(body);
  let binary = "";
  for (let start = 0; start < bytes.length; start += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(start, start + BASE64_CHUNK_BYTES));
  }
  return btoa(binary);
}

export default hooks;
