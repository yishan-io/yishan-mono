import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { type TokenCheck, checkToken, extractToken } from "./auth";
import type { RelayEnv } from "./env";
import { SESSION_HEADERS, SESSION_PATHS } from "./nodeSession";
import { CLOSE_UPGRADE_REQUIRED, PROTOCOL_QUERY_PARAM, PROTOCOL_VERSION } from "./protocol";
import { nodeSessionStub, userNodesStub } from "./stubs";

export { NodeSession } from "./nodeSession";
export { UserNodes } from "./userNodes";

type RelayContext = Context<{ Bindings: RelayEnv }>;

const MAX_NODE_ID_LENGTH = 128;
const UPGRADE_REQUIRED_REASON = "relay protocol 2 required: upgrade yishan";

const app = new Hono<{ Bindings: RelayEnv }>();

app.use("/api/*", cors({ origin: "*", allowHeaders: ["Authorization"], allowMethods: ["GET"] }));

app.get("/healthz", (c) => c.json({ ok: true }));

// Daemon connection. Old daemons (legacy relay token or no protocol=2) are
// accepted and closed at once with a reason they log, instead of a bare 401.
app.get("/ws", async (c) => {
  const upgradeError = requireUpgrade(c);
  if (upgradeError) {
    return upgradeError;
  }
  const check = await checkRequestToken(c);
  if (check.kind === "legacyRelay") {
    return closeWebSocket(CLOSE_UPGRADE_REQUIRED, UPGRADE_REQUIRED_REASON);
  }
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
  const check = await checkRequestToken(c);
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

app.get("/api/v1/me/nodes", async (c) => {
  const check = await checkRequestToken(c);
  if (check.kind !== "access") {
    return c.json({ error: "unauthorized" }, 401);
  }
  const nodes = await userNodesStub(c.env, check.userId).list(check.userId);
  return c.json({ nodes });
});

function requireUpgrade(c: RelayContext): Response | null {
  return c.req.header("Upgrade")?.toLowerCase() === "websocket" ? null : c.text("expected a WebSocket upgrade", 426);
}

async function checkRequestToken(c: RelayContext): Promise<TokenCheck> {
  const token = extractToken(c.req.raw);
  if (!token) {
    return { kind: "invalid" };
  }
  return checkToken(token, { secret: c.env.JWT_ACCESS_SECRET, issuer: c.env.JWT_ISSUER, audience: c.env.JWT_AUDIENCE });
}

function nodeIdOf(c: RelayContext): string | null {
  const nodeId = c.req.query("nodeId")?.trim() ?? "";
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
