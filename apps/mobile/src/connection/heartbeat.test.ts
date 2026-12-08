import { RELAY_PING_FRAME, RELAY_PONG_FRAME } from "@yishan-io/core/relay";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HEARTBEAT_INTERVAL_MS, HEARTBEAT_TIMEOUT_MS, startHeartbeat } from "@/connection/heartbeat";
import { FakeSocket } from "@/connection/testSupport";

describe("startHeartbeat", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const socket = new FakeSocket("wss://relay.example");
    socket.open();
    const onDead = vi.fn();
    const heartbeat = startHeartbeat(socket as unknown as WebSocket, onDead);
    return { socket, onDead, heartbeat };
  }

  it("keeps a connection whose pings are answered", () => {
    const { socket, onDead } = setup();

    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
    expect(socket.sent).toEqual([RELAY_PING_FRAME]);
    socket.receive(RELAY_PONG_FRAME);
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);

    expect(socket.sent).toEqual([RELAY_PING_FRAME, RELAY_PING_FRAME]);
    expect(onDead).not.toHaveBeenCalled();
  });

  it("reports a connection whose ping gets no pong, once", () => {
    const { onDead } = setup();

    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS + HEARTBEAT_TIMEOUT_MS);
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS * 3);

    expect(onDead).toHaveBeenCalledTimes(1);
  });

  it("probes at once and does not stack pings while one is waiting", () => {
    const { socket, heartbeat, onDead } = setup();

    heartbeat.probe();
    heartbeat.probe();
    expect(socket.sent).toEqual([RELAY_PING_FRAME]);
    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS);

    expect(onDead).toHaveBeenCalledTimes(1);
  });

  it("stops when the socket closes", () => {
    const { socket, onDead } = setup();

    socket.close();
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS * 2);

    expect(socket.sent).toEqual([]);
    expect(onDead).not.toHaveBeenCalled();
  });
});
