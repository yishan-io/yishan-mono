import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionExpiredError } from "@/auth/errors";
import { RETRY_DELAYS_MS, SOCKET_OPEN_TIMEOUT_MS, createRelaySocketOpener } from "@/connection/openRelaySocket";
import { createFakeSocketFactory } from "@/connection/testSupport";

describe("createRelaySocketOpener", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(getAccessToken: () => Promise<string>) {
    const factory = createFakeSocketFactory();
    const onSocketOpened = vi.fn();
    const openSocket = createRelaySocketOpener({
      relayBaseUrl: "https://relay.example",
      nodeId: "node-1",
      getAccessToken,
      createSocket: factory.create,
      onSocketOpened,
    });
    return { factory, onSocketOpened, openSocket };
  }

  it("gets a token for every attempt and resolves once the socket is open", async () => {
    let issued = 0;
    const { factory, onSocketOpened, openSocket } = setup(async () => `token-${++issued}`);

    const first = openSocket();
    await vi.advanceTimersByTimeAsync(0);
    factory.sockets[0]?.open();
    await expect(first).resolves.toBe(factory.sockets[0]);
    expect(onSocketOpened).toHaveBeenCalledWith(factory.sockets[0]);

    const second = openSocket();
    await vi.advanceTimersByTimeAsync(0);
    factory.sockets[1]?.open();
    await second;

    expect(factory.sockets.map((socket) => socket.url)).toEqual([
      "wss://relay.example/client/ws?nodeId=node-1&token=token-1",
      "wss://relay.example/client/ws?nodeId=node-1&token=token-2",
    ]);
  });

  it("fails when the relay refuses the socket, and waits longer before each next attempt", async () => {
    const { factory, openSocket } = setup(async () => "token");

    const first = openSocket();
    await vi.advanceTimersByTimeAsync(0);
    factory.sockets[0]?.fail();
    await expect(first).rejects.toThrow("The relay connection could not be opened");

    const second = openSocket().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync((RETRY_DELAYS_MS[1] ?? 0) - 1);
    expect(factory.sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(factory.sockets).toHaveLength(2);
    factory.sockets[1]?.open();
    await second;

    // A success resets the wait.
    const third = openSocket();
    await vi.advanceTimersByTimeAsync(0);
    expect(factory.sockets).toHaveLength(3);
    factory.sockets[2]?.open();
    await third;
  });

  it("closes a socket that does not open in time", async () => {
    const { factory, openSocket } = setup(async () => "token");

    const attempt = expect(openSocket()).rejects.toThrow("Opening the relay connection timed out");
    await vi.advanceTimersByTimeAsync(SOCKET_OPEN_TIMEOUT_MS);

    await attempt;
    expect(factory.sockets[0]?.readyState).toBe(3);
  });

  it("passes on an expired sign-in without opening a socket", async () => {
    const { factory, openSocket } = setup(async () => {
      throw new SessionExpiredError();
    });

    await expect(openSocket()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(factory.sockets).toHaveLength(0);
  });
});
