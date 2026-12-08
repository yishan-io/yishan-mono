import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionExpiredError } from "@/auth/errors";
import type { ConnectionState } from "@/connection/connectionState";
import { HEARTBEAT_INTERVAL_MS, HEARTBEAT_TIMEOUT_MS } from "@/connection/heartbeat";
import { NodeConnection } from "@/connection/nodeConnection";
import { type FakeSocket, createFakeSocketFactory, nodeStatusFrame } from "@/connection/testSupport";

/** Lets the client's open, reconnect and request promises settle. */
async function settle(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

function answerAll(socket: FakeSocket | undefined, method: string): void {
  for (const request of socket?.requests() ?? []) {
    if (request.method === method) {
      socket?.receive({ jsonrpc: "2.0", id: request.id, result: { ok: true } });
    }
  }
}

describe("NodeConnection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(getAccessToken: () => Promise<string> = async () => "token") {
    const factory = createFakeSocketFactory();
    const states: ConnectionState[] = [];
    const onResynced = vi.fn();
    const connection = new NodeConnection({
      relayBaseUrl: "https://relay.example",
      nodeId: "node-1",
      getAccessToken,
      createSocket: factory.create,
      onStateChange: (state) => states.push(state),
      onResynced,
    });
    return { factory, states, onResynced, connection };
  }

  /** Starts the connection and opens its first socket with the node online. */
  async function connectOnline(context: ReturnType<typeof setup>): Promise<FakeSocket> {
    context.connection.start();
    await settle();
    const socket = context.factory.sockets[0] as FakeSocket;
    socket.open();
    await settle();
    socket.receive(nodeStatusFrame("online"));
    return socket;
  }

  it("calls daemon.ping through the relay once the node is online", async () => {
    const context = setup();
    const socket = await connectOnline(context);

    const ping = context.connection.client.call("daemon.ping");
    await settle();
    const request = socket.requests().at(-1);
    socket.receive({ jsonrpc: "2.0", id: request?.id, result: { status: "ok" } });

    await expect(ping).resolves.toEqual({ status: "ok" });
    expect(context.states).toEqual(["connected"]);
  });

  it("shows the computer offline, then registers subscriptions again and resyncs when it is back", async () => {
    const context = setup();
    const socket = await connectOnline(context);
    context.connection.client.subscribe("events.frontendStream", undefined, vi.fn());
    await settle();
    answerAll(socket, "events.frontendStream");

    socket.receive(nodeStatusFrame("offline"));
    expect(context.connection.getState()).toBe("offline");
    socket.receive(nodeStatusFrame("online"));
    await settle();

    const streams = socket.requests().filter((request) => request.method === "events.frontendStream");
    expect(streams).toHaveLength(2);
    expect(context.states).toEqual(["connected", "offline", "connected"]);
    expect(context.onResynced).toHaveBeenCalledTimes(1);
  });

  it("reconnects with a fresh token after the socket drops", async () => {
    let issued = 0;
    const context = setup(async () => `token-${++issued}`);
    const first = await connectOnline(context);

    first.fail();
    expect(context.connection.getState()).toBe("connecting");
    await settle(1_000);
    const second = context.factory.sockets[1] as FakeSocket;
    expect(second.url).toContain("token=token-2");
    second.open();
    await settle();
    second.receive(nodeStatusFrame("online"));

    expect(context.states).toEqual(["connected", "connecting", "connected"]);
    expect(context.onResynced).toHaveBeenCalledTimes(1);
  });

  it("replaces a socket whose heartbeat goes unanswered", async () => {
    const context = setup();
    const first = await connectOnline(context);

    await settle(HEARTBEAT_INTERVAL_MS + HEARTBEAT_TIMEOUT_MS);

    expect(first.readyState).toBe(3);
    expect(context.factory.sockets).toHaveLength(2);
    expect(context.connection.getState()).toBe("connecting");
  });

  it("stops trying and asks to sign in again when the sign-in has expired", async () => {
    const context = setup(async () => {
      throw new SessionExpiredError();
    });

    context.connection.start();
    await settle(60_000);

    expect(context.states).toEqual(["signInAgain"]);
    expect(context.factory.sockets).toHaveLength(0);
  });
});
