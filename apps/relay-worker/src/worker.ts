import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { checkRequestToken } from "./auth";
import type { RelayEnv } from "./env";
import hooks, { HOOK_SECRET_PATH } from "./hooks";
import { SESSION_HEADERS, SESSION_PATHS } from "./nodeSession";
import { CLOSE_UPGRADE_REQUIRED, PROTOCOL_QUERY_PARAM, PROTOCOL_VERSION } from "./protocol";
import { nodeSessionStub, userNodesStub } from "./stubs";

export { NodeSession } from "./nodeSession";
export { UserNodes } from "./userNodes";

type RelayContext = Context<{ Bindings: RelayEnv }>;

const MAX_NODE_ID_LENGTH = 128;
const UPGRADE_REQUIRED_REASON = "relay protocol 2 required: upgrade yishan";
const MISSING_SECRET_ERROR = "JWT_ACCESS_SECRET not set";
const MISCONFIGURED = "relay misconfigured";
const NODES_PATH = "/api/v1/me/nodes";
const NODE_PATH = `${NODES_PATH}/:nodeId` as const;
const AUTHENTICATED_ROUTES = ["/ws", "/client/ws", NODES_PATH, NODE_PATH, HOOK_SECRET_PATH] as const;

const app = new Hono<{ Bindings: RelayEnv }>();

app.use("/api/*", cors({ origin: "*", allowHeaders: ["Authorization"], allowMethods: ["GET", "DELETE"] }));

// Without the secret every token check would fail as a 401 that looks like a bad token.
// Answer 503 instead, before any upgrade or token check, and say why in the log.
for (const path of AUTHENTICATED_ROUTES) {
  app.use(path, async (c, next) => {
    if (hasAccessSecret(c.env)) {
      await next();
      return;
    }
    console.error(`${MISCONFIGURED}: ${MISSING_SECRET_ERROR}; set it with wrangler secret put JWT_ACCESS_SECRET`);
    return path.startsWith("/api/") ? c.json({ error: MISCONFIGURED }, 503) : c.text(MISCONFIGURED, 503);
  });
}

// Reports the missing secret too, so a deploy smoke check (curl -f /healthz) catches it.
app.get("/healthz", (c) =>
  hasAccessSecret(c.env) ? c.json({ ok: true }) : c.json({ ok: false, error: MISSING_SECRET_ERROR }, 503),
);

// Daemon connection. Old daemons (no protocol=2) are accepted and closed at
// once with a reason they log, instead of a bare 4xx.
app.get("/ws", async (c) => {
  const upgradeError = requireUpgrade(c);
  if (upgradeError) {
    return upgradeError;
  }
  const check = await checkRequestToken(c.req.raw, c.env);
  if (check.kind !== "access") {
    return c.text("unauthorized", 401);
  }
  const nodeId = nodeIdOf(c);
  if (!nodeId) {
    return c.text("missing or invalid nodeId", 400);
  }
  if (c.req.query(PROTOCOL_QUERY_PARAM) !== String(PROTOCOL_VERSION)) {
    return closeWebSocket(CLOSE_UPGRADE_REQUIRED, UPGRADE_REQUIRED_REASON);
  }
  const headers = new Headers(c.req.raw.headers);
  headers.set(SESSION_HEADERS.userId, check.userId);
  headers.set(SESSION_HEADERS.nodeId, nodeId);
  headers.set(SESSION_HEADERS.daemonVersion, c.req.query("version")?.trim() ?? "");
  const url = new URL(SESSION_PATHS.daemon, c.req.url);
  return nodeSessionStub(c.env, check.userId, nodeId).fetch(new Request(url, { headers }));
});

// Client connection (mobile, web, test page) to one of the caller's own nodes.
app.get("/client/ws", async (c) => {
  const upgradeError = requireUpgrade(c);
  if (upgradeError) {
    return upgradeError;
  }
  const check = await checkRequestToken(c.req.raw, c.env);
  if (check.kind !== "access") {
    return c.text("unauthorized", 401);
  }
  const nodeId = nodeIdOf(c);
  if (!nodeId) {
    return c.text("missing or invalid nodeId", 400);
  }
  const url = new URL(SESSION_PATHS.client, c.req.url);
  return nodeSessionStub(c.env, check.userId, nodeId).fetch(new Request(url, { headers: c.req.raw.headers }));
});

app.get(NODES_PATH, async (c) => {
  const check = await checkRequestToken(c.req.raw, c.env);
  if (check.kind !== "access") {
    return c.json({ error: "unauthorized" }, 401);
  }
  const nodes = await userNodesStub(c.env, check.userId).list(check.userId);
  return c.json({ nodes });
});

// Forgets an offline node; it is listed again when its daemon connects. An unknown node
// answers 204 too, so a repeated request is harmless.
app.delete(NODE_PATH, async (c) => {
  const check = await checkRequestToken(c.req.raw, c.env);
  if (check.kind !== "access") {
    return c.json({ error: "unauthorized" }, 401);
  }
  const nodeId = validNodeId(c.req.param("nodeId"));
  if (!nodeId) {
    return c.json({ error: "invalid nodeId" }, 400);
  }
  const isForgotten = await userNodesStub(c.env, check.userId).forget(check.userId, nodeId);
  return isForgotten ? c.body(null, 204) : c.json({ error: "node is online" }, 409);
});

// Webhook ingress and the hook secret endpoint (hooks.ts).
app.route("/", hooks);

function hasAccessSecret(env: RelayEnv): boolean {
  return typeof env.JWT_ACCESS_SECRET === "string" && env.JWT_ACCESS_SECRET.trim() !== "";
}

function requireUpgrade(c: RelayContext): Response | null {
  return c.req.header("Upgrade")?.toLowerCase() === "websocket" ? null : c.text("expected a WebSocket upgrade", 426);
}

function nodeIdOf(c: RelayContext): string | null {
  return validNodeId(c.req.query("nodeId"));
}

function validNodeId(value: string | undefined): string | null {
  const nodeId = value?.trim() ?? "";
  return nodeId.length > 0 && nodeId.length <= MAX_NODE_ID_LENGTH ? nodeId : null;
}

/** Completes the upgrade only to close at once, so the caller sees the close code and reason. */
function closeWebSocket(code: number, reason: string): Response {
  const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}

export default app;
