import { SELF, env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NodeSession } from "./nodeSession";
import {
  CLOSE_REPLACED,
  CLOSE_UPGRADE_REQUIRED,
  CODE_FRAME_TOO_LARGE,
  CODE_NODE_OFFLINE,
  MAX_CLIENT_FRAME_BYTES,
  PING_FRAME,
  PONG_FRAME,
  encodeClientBinary,
} from "./protocol";
import { userNodesStub } from "./stubs";
import {
  TEST_TOKEN_SETTINGS,
  TestSocket,
  connectClient,
  connectDaemon,
  openSocket,
  signTestToken,
} from "./testSupport";
import { UserNodes } from "./userNodes";
import app from "./worker";

const ONLINE = { jsonrpc: "2.0", method: "relay.nodeStatus", params: { status: "online" } };
const OFFLINE = { jsonrpc: "2.0", method: "relay.nodeStatus", params: { status: "offline" } };
const CLIENT_ID_PATTERN = /^c_[0-9a-f]{16}$/;

// Each test uses its own user id: Durable Objects outlive a single test.
function uniqueUser(): string {
  return `user-${crypto.getRandomValues(new Uint32Array(1))[0]}`;
}

async function expectRefused(path: string, token: string | undefined, status: number): Promise<void> {
  const result = await openSocket(path, token);
  expect(result).toBeInstanceOf(Response);
  expect((result as Response).status).toBe(status);
}

async function expectClosedWith(path: string, token: string, code: number): Promise<void> {
  const result = await openSocket(path, token);
  expect(result).toBeInstanceOf(TestSocket);
  const closed = await (result as TestSocket).closed;
  expect(closed.code).toBe(code);
  expect(closed.reason).toContain("upgrade yishan");
}

async function listNodes(token: string): Promise<{ nodeId: string; online: boolean }[]> {
  const response = await SELF.fetch("http://relay.test/api/v1/me/nodes", {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { nodes: { nodeId: string; online: boolean }[] }).nodes;
}

describe("GET /healthz", () => {
  it("answers ok", async () => {
    const response = await SELF.fetch("http://relay.test/healthz");
    expect(await response.json()).toEqual({ ok: true });
  });
});

describe("without JWT_ACCESS_SECRET", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Calls the app directly: the test pool always binds the secret.
  async function fetchWithoutSecret(path: string, headers: Record<string, string> = {}): Promise<Response> {
    const request = new Request(`http://relay.test${path}`, { headers });
    return app.fetch(request, { ...env, JWT_ACCESS_SECRET: "" });
  }

  it.each([
    ["/ws?nodeId=n1&protocol=2", { Upgrade: "websocket" }],
    ["/client/ws?nodeId=n1", { Upgrade: "websocket" }],
    ["/api/v1/me/nodes", {}],
    ["/api/v1/me/nodes/n1", {}],
  ])("answers 503 on %s and logs the secret's name", async (path, headers) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const token = await signTestToken("u1");
    const response = await fetchWithoutSecret(path, { ...headers, Authorization: `Bearer ${token}` });
    expect(response.status).toBe(503);
    expect(await response.text()).toContain("relay misconfigured");
    expect(logged).toHaveBeenCalledOnce();
    const message = String(logged.mock.calls[0]?.[0]);
    expect(message).toContain("JWT_ACCESS_SECRET");
    expect(message).not.toContain(TEST_TOKEN_SETTINGS.secret);
  });

  it("reports the missing secret on /healthz", async () => {
    const response = await fetchWithoutSecret("/healthz");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: "JWT_ACCESS_SECRET not set" });
  });
});

describe("daemon handshake", () => {
  it("refuses a request without a token", async () => {
    await expectRefused("/ws?nodeId=n1&protocol=2", undefined, 401);
  });

  it("refuses a token signed with another secret", async () => {
    await expectRefused("/ws?nodeId=n1&protocol=2", await signTestToken("u1", { secret: "other" }), 401);
  });

  it("refuses a plain HTTP request", async () => {
    const response = await SELF.fetch("http://relay.test/ws?nodeId=n1&protocol=2");
    expect(response.status).toBe(426);
  });

  it("closes a daemon without protocol=2 with upgrade required", async () => {
    await expectClosedWith("/ws?nodeId=n1", await signTestToken("u1"), CLOSE_UPGRADE_REQUIRED);
  });

  it("refuses a missing nodeId", async () => {
    await expectRefused("/ws?protocol=2", await signTestToken("u1"), 400);
  });
});

describe("client handshake", () => {
  it("refuses a request without a token", async () => {
    await expectRefused("/client/ws?nodeId=n1", undefined, 401);
  });

  it("refuses a legacy relay token", async () => {
    await expectRefused("/client/ws?nodeId=n1", await signTestToken("u1", { type: "relay" }), 401);
  });

  it("cannot reach another user's node", async () => {
    const owner = uniqueUser();
    const daemon = await connectDaemon(owner, "n1");
    const intruder = await connectClient(uniqueUser(), "n1");
    expect(intruder.status).toMatchObject(OFFLINE);
    intruder.socket.send('{"jsonrpc":"2.0","id":1,"method":"daemon.ping"}');
    expect(await intruder.socket.nextJson()).toMatchObject({ id: 1, error: { code: CODE_NODE_OFFLINE } });
    expect(await daemon.drain()).toEqual([]);
    expect(await listNodes(await signTestToken(uniqueUser()))).toEqual([]);
  });
});

describe("routing between clients and the daemon", () => {
  it("keeps two clients' replies apart", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const first = await connectClient(user, "n1");
    const second = await connectClient(user, "n1");
    expect([first.status, second.status]).toMatchObject([ONLINE, ONLINE]);
    const firstOpen = await daemon.nextEnvelope();
    const secondOpen = await daemon.nextEnvelope();
    expect([firstOpen.kind, secondOpen.kind]).toEqual(["open", "open"]);
    expect(firstOpen.clientId).toMatch(CLIENT_ID_PATTERN);
    expect(firstOpen.clientId).not.toBe(secondOpen.clientId);
    expect(first.status).toMatchObject({ params: { clientId: firstOpen.clientId } });
    expect(second.status).toMatchObject({ params: { clientId: secondOpen.clientId } });

    const request = '{"jsonrpc":"2.0","id":1,"method":"daemon.ping"}';
    first.socket.send(request);
    expect(await daemon.nextEnvelope()).toEqual({ kind: "msg", clientId: firstOpen.clientId, payload: request });

    daemon.replyTo(firstOpen.clientId, '{"jsonrpc":"2.0","id":1,"result":"first"}');
    daemon.replyTo(secondOpen.clientId, '{"jsonrpc":"2.0","id":1,"result":"second"}');
    expect(await first.socket.nextJson()).toMatchObject({ result: "first" });
    expect(await second.socket.nextJson()).toMatchObject({ result: "second" });
    expect(await first.socket.drain()).toEqual([]);
  });

  it("routes binary frames by client id", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const client = await connectClient(user, "n1");
    const { clientId } = await daemon.nextEnvelope();
    // Test-side sockets deliver binary frames as Blobs.
    const received = new Promise<Blob>((resolve) => {
      client.socket.ws.addEventListener("message", (event) => {
        if (event.data instanceof Blob) resolve(event.data);
      });
    });
    daemon.ws.send(encodeClientBinary(clientId, new Uint8Array([2, 115, 49, 0, 104, 105])));
    expect(Array.from(new Uint8Array(await (await received).arrayBuffer()))).toEqual([2, 115, 49, 0, 104, 105]);
  });

  it("tells the daemon when a client leaves", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const client = await connectClient(user, "n1");
    const { clientId } = await daemon.nextEnvelope();
    client.socket.close();
    expect(await daemon.nextEnvelope()).toEqual({ kind: "close", clientId });
    expect((await client.socket.closed).code).toBe(1000);
  });

  it("answers heartbeats and refuses oversized client frames", async () => {
    const user = uniqueUser();
    await connectDaemon(user, "n1");
    const client = await connectClient(user, "n1");
    client.socket.send(PING_FRAME);
    expect(await client.socket.next()).toBe(PONG_FRAME);
    client.socket.send(`{"jsonrpc":"2.0","id":9,"method":"x","params":"${"a".repeat(MAX_CLIENT_FRAME_BYTES)}"}`);
    expect(await client.socket.nextJson()).toMatchObject({ id: 9, error: { code: CODE_FRAME_TOO_LARGE } });
  });
});

describe("daemon lifecycle", () => {
  it("tells clients the node is offline when the daemon drops, and keeps them connected", async () => {
    const user = uniqueUser();
    const daemon = await connectDaemon(user, "n1");
    const client = await connectClient(user, "n1");
    const token = await signTestToken(user);
    expect(await listNodes(token)).toMatchObject([{ nodeId: "n1", online: true }]);

    daemon.close();
    expect(await client.socket.nextJson()).toMatchObject(OFFLINE);
    client.socket.send('{"jsonrpc":"2.0","id":"r1","method":"daemon.ping"}');
    expect(await client.socket.nextJson()).toMatchObject({ id: "r1", error: { code: CODE_NODE_OFFLINE } });
    expect(await listNodes(token)).toMatchObject([{ nodeId: "n1", online: false }]);

    const reconnected = await connectDaemon(user, "n1");
    expect(await client.socket.nextJson()).toMatchObject(ONLINE);
    expect((await reconnected.nextEnvelope()).kind).toBe("open");
  });

  it("replaces an older daemon connection of the same node", async () => {
    const user = uniqueUser();
    const older = await connectDaemon(user, "n1");
    const client = await connectClient(user, "n1");
    await older.nextEnvelope();

    const newer = await connectDaemon(user, "n1");
    expect((await older.closed).code).toBe(CLOSE_REPLACED);
    const { clientId } = await newer.nextEnvelope();
    expect(await client.socket.nextJson()).toMatchObject(ONLINE);

    const request = '{"jsonrpc":"2.0","id":2,"method":"daemon.ping"}';
    client.socket.send(request);
    expect(await newer.nextEnvelope()).toEqual({ kind: "msg", clientId, payload: request });
    expect(await client.socket.drain()).toEqual([]);
  });
});

describe("DELETE /api/v1/me/nodes/:nodeId", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function forget(nodeId: string, token?: string): Promise<number> {
    const response = await SELF.fetch(`http://relay.test/api/v1/me/nodes/${nodeId}`, {
      method: "DELETE",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    await response.text();
    return response.status;
  }

  async function connectThenDrop(user: string, nodeId: string, token: string): Promise<void> {
    (await connectDaemon(user, nodeId)).close();
    await vi.waitFor(async () => {
      expect(await listNodes(token)).toContainEqual(expect.objectContaining({ nodeId, online: false }));
    });
  }

  it("refuses a request without an access token", async () => {
    expect(await forget("n1")).toBe(401);
    expect(await forget("n1", await signTestToken("u1", { type: "relay" }))).toBe(401);
  });

  it.each([
    ["blank", "%20"],
    ["too long", "n".repeat(129)],
  ])("refuses a %s node id", async (_name, nodeId) => {
    expect(await forget(nodeId, await signTestToken("u1"))).toBe(400);
  });

  it("keeps a node whose daemon is connected", async () => {
    const user = uniqueUser();
    const token = await signTestToken(user);
    const daemon = await connectDaemon(user, "n1");
    expect(await forget("n1", token)).toBe(409);
    expect(await listNodes(token)).toEqual([expect.objectContaining({ nodeId: "n1", online: true })]);
    daemon.close();
  });

  it("forgets an offline node, and lists it again when its daemon connects", async () => {
    const user = uniqueUser();
    const token = await signTestToken(user);
    await connectThenDrop(user, "n1", token);
    await connectThenDrop(user, "n2", token);

    expect(await forget("n1", token)).toBe(204);
    expect(await listNodes(token)).toEqual([expect.objectContaining({ nodeId: "n2" })]);
    expect(await forget("n1", token)).toBe(204);

    const daemon = await connectDaemon(user, "n1");
    expect(await listNodes(token)).toContainEqual(expect.objectContaining({ nodeId: "n1", online: true }));
    daemon.close();
  });

  it("keeps a node whose daemon is listed but not accepted yet", async () => {
    const user = uniqueUser();
    const token = await signTestToken(user);
    await connectThenDrop(user, "n1", token);
    const nodeConnected = UserNodes.prototype.nodeConnected;
    let isForgotten: boolean | undefined;
    vi.spyOn(UserNodes.prototype, "nodeConnected").mockImplementationOnce(async function (this: UserNodes, ...args) {
      await nodeConnected.apply(this, args);
      isForgotten = await this.forget(user, "n1");
    });
    const daemon = await connectDaemon(user, "n1");
    expect(isForgotten).toBe(false);
    expect(await listNodes(token)).toEqual([expect.objectContaining({ nodeId: "n1", online: true })]);
    daemon.close();
  });

  it("keeps a node whose daemon connects just after the online check", async () => {
    const user = uniqueUser();
    const token = await signTestToken(user);
    await connectThenDrop(user, "n1", token);
    vi.spyOn(NodeSession.prototype, "isDaemonConnected").mockImplementationOnce(async () => {
      await userNodesStub(env, user).nodeConnected("n1", "0.28.0");
      return false;
    });
    expect(await forget("n1", token)).toBe(409);
    expect(await listNodes(token)).toEqual([expect.objectContaining({ nodeId: "n1" })]);
  });

  it("leaves another user's node alone", async () => {
    const owner = uniqueUser();
    const ownerToken = await signTestToken(owner);
    await connectThenDrop(owner, "n1", ownerToken);
    expect(await forget("n1", await signTestToken(uniqueUser()))).toBe(204);
    expect(await listNodes(ownerToken)).toEqual([expect.objectContaining({ nodeId: "n1" })]);
  });
});
