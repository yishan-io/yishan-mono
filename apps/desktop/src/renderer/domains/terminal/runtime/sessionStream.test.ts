// @vitest-environment jsdom
import type { DaemonNotification } from "@renderer/transport/daemon";
import { type Mock, beforeEach, describe, expect, it, vi } from "vitest";

type Client = typeof import("./sessionStream");

const transport = vi.hoisted(() => ({
  call: vi.fn(),
  sendBinary: vi.fn(),
  subscribe: vi.fn(),
  subscribeBinary: vi.fn(),
  subscribeConnectionStatus: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () => ({ daemonClient: transport }));

describe("daemon terminal client", () => {
  let client: Client;
  let subscribeTransportMock: Mock<
    (method: string, params: unknown, listener: (event: DaemonNotification) => void) => () => void
  >;
  let binaryListener: ((frame: ArrayBuffer) => void) | undefined;
  let statusListener: ((status: "connected" | "connecting" | "disconnected") => void) | undefined;

  /** Delivers one binary output frame: [0x02] [sessionId + '\0'] [bytes]. */
  function emitOutput(sessionId: string, text: string) {
    const encoder = new TextEncoder();
    binaryListener?.(new Uint8Array([0x02, ...encoder.encode(sessionId), 0, ...encoder.encode(text)]).buffer);
  }

  beforeEach(async () => {
    vi.resetModules();
    binaryListener = undefined;
    statusListener = undefined;
    transport.call.mockReset().mockResolvedValue({});
    transport.sendBinary.mockReset();
    subscribeTransportMock = transport.subscribe.mockReset().mockImplementation(() => () => {});
    transport.subscribeBinary.mockReset().mockImplementation((listener: (frame: ArrayBuffer) => void) => {
      binaryListener = listener;
      return () => {
        binaryListener = undefined;
      };
    });
    transport.subscribeConnectionStatus.mockReset().mockImplementation((listener: typeof statusListener) => {
      statusListener = listener;
      return () => {};
    });
    client = await import("./sessionStream");
  });

  function makeHandlers() {
    const heard: string[] = [];
    const text = (chunk: Uint8Array) => new TextDecoder().decode(chunk);
    return {
      heard,
      onHistory: (history: Uint8Array) => heard.push(`history:${text(history)}`),
      onOutput: (chunk: Uint8Array) => heard.push(`output:${text(chunk)}`),
      onExit: () => heard.push("exit"),
      onLagged: () => heard.push("lagged"),
    };
  }

  function emitEnd(method: "terminal.exit" | "terminal.lagged", sessionId: string) {
    const listener = subscribeTransportMock.mock.calls.find((entry) => entry[0] === method)?.[2];
    listener?.({ method, payload: { sessionId } });
  }

  const emitExit = (sessionId: string) => emitEnd("terminal.exit", sessionId);

  it("delivers the history, the live output, then the exit", async () => {
    transport.call.mockResolvedValue({ history: btoa("before"), running: true });
    const handlers = makeHandlers();
    await client.subscribeTerminalOutput("session-1", handlers);

    emitOutput("session-1", "live");
    emitOutput("session-2", "other");
    emitExit("session-2");
    emitExit("session-1");

    expect(transport.call).toHaveBeenCalledWith("terminal.subscribe", { sessionId: "session-1" });
    expect(handlers.heard).toEqual(["history:before", "output:live", "exit"]);
  });

  it("holds live output that arrives before the history", async () => {
    let answer: (value: unknown) => void = () => undefined;
    transport.call.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const handlers = makeHandlers();
    const subscribing = client.subscribeTerminalOutput("session-1", handlers);
    emitOutput("session-1", "live");
    emitExit("session-1");
    expect(handlers.heard).toEqual([]);

    answer({ history: btoa("before"), running: true });
    await subscribing;

    expect(handlers.heard).toEqual(["history:before", "output:live", "exit"]);
  });

  it("reports the exit of a session that already ended", async () => {
    transport.call.mockResolvedValue({ history: btoa("done"), running: false });
    const handlers = makeHandlers();
    await client.subscribeTerminalOutput("session-1", handlers);

    expect(handlers.heard).toEqual(["history:done", "exit"]);
  });

  it("reports a stream that fell behind, also when that comes before the history", async () => {
    transport.call.mockResolvedValue({ history: btoa("before"), running: true });
    const handlers = makeHandlers();
    const subscribing = client.subscribeTerminalOutput("session-1", handlers);
    emitEnd("terminal.lagged", "session-1");
    await subscribing;
    expect(handlers.heard).toEqual(["history:before", "lagged"]);

    emitEnd("terminal.lagged", "session-2");
    emitEnd("terminal.lagged", "session-1");
    expect(handlers.heard).toEqual(["history:before", "lagged", "lagged"]);
  });

  it("recognizes a session the daemon does not know by its error code", async () => {
    transport.call.mockRejectedValue(Object.assign(new Error("any words"), { code: -32004 }));
    const error = await client.subscribeTerminalOutput("session-1", makeHandlers()).catch((reason) => reason);

    expect(client.isSessionNotFoundError(error)).toBe(true);
    expect(client.isSessionNotFoundError(new Error("terminal session not found"))).toBe(false);
  });

  it("stops delivering after unsubscribe and tells the daemon", async () => {
    transport.call.mockResolvedValue({ history: "", running: true });
    const handlers = makeHandlers();
    const subscription = await client.subscribeTerminalOutput("session-1", handlers);

    await subscription.unsubscribe();
    emitOutput("session-1", "late");
    emitExit("session-1");

    expect(handlers.heard).toEqual(["history:"]);
    expect(transport.call).toHaveBeenCalledWith("terminal.unsubscribe", { sessionId: "session-1", subscriptionId: 0 });
  });

  it("sends input as a binary frame while the socket is open and as an RPC otherwise", async () => {
    await client.writeTerminalInput({ sessionId: "session-1", data: "ls\r" });
    expect(transport.call).toHaveBeenCalledWith("terminal.send", { sessionId: "session-1", input: "ls\r" });
    expect(transport.sendBinary).not.toHaveBeenCalled();

    statusListener?.("connected");
    await client.writeTerminalInput({ sessionId: "session-1", data: "ls\r" });

    expect(transport.sendBinary).toHaveBeenCalledOnce();
    expect(transport.call).toHaveBeenCalledTimes(1);
  });

  it("resizes to at least one cell", async () => {
    await client.resizeTerminal({ sessionId: "session-1", cols: 0, rows: 24.7 });

    expect(transport.call).toHaveBeenCalledWith("terminal.resize", { sessionId: "session-1", cols: 1, rows: 24 });
  });
});
