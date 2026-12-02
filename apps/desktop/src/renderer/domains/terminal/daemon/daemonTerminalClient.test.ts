// @vitest-environment jsdom
import type { DaemonNotification } from "@renderer/transport/daemon";
import { type Mock, beforeEach, describe, expect, it, vi } from "vitest";

type Client = typeof import("./daemonTerminalClient");

const transport = vi.hoisted(() => ({
  call: vi.fn(),
  sendBinary: vi.fn(),
  subscribe: vi.fn(),
  subscribeBinary: vi.fn(),
  subscribeConnectionStatus: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () => transport);

/**
 * Regression coverage for the desktop8 refactor bug where terminal output
 * frames lost the `type: "output"` discriminator. `terminalSessionService`
 * treats any payload without `type === "output"` as an exit event and closes
 * the tab, so a missing discriminator made every terminal tab auto-close the
 * moment the shell prompt arrived.
 */
describe("daemon terminal client", () => {
  let client: Client;
  let subscribeTransportMock: Mock<
    (method: string, params: unknown, listener: (event: DaemonNotification) => void) => () => void
  >;
  let notifySubscription: ((event: DaemonNotification) => void) | undefined;
  let binaryListener: ((frame: ArrayBuffer) => void) | undefined;
  let statusListener: ((status: "connected" | "connecting" | "disconnected") => void) | undefined;

  beforeEach(async () => {
    vi.resetModules();
    notifySubscription = undefined;
    binaryListener = undefined;
    statusListener = undefined;
    transport.call.mockReset().mockResolvedValue({});
    transport.sendBinary.mockReset();
    subscribeTransportMock = transport.subscribe
      .mockReset()
      .mockImplementation((_method: string, _params: unknown, listener: (event: DaemonNotification) => void) => {
        notifySubscription = listener;
        return () => {
          notifySubscription = undefined;
        };
      });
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
    client = await import("./daemonTerminalClient");
  });

  it("includes type:output when routing binary terminal output frames", async () => {
    const onData = vi.fn();
    await client.subscribeTerminalOutput({ sessionId: "session-1" }, { onData });

    // Binary frame: [0x02] 'session-1' \0 'ls output'
    const frame = new Uint8Array([
      0x02,
      ...new TextEncoder().encode("session-1"),
      0,
      ...new TextEncoder().encode("hello"),
    ]);
    binaryListener?.(frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength));

    const event = onData.mock.calls[0]?.[0] as {
      type?: string;
      sessionId?: string;
      chunk?: Uint8Array;
      nextIndex?: number;
    };
    expect(event?.type).toBe("output");
    expect(event?.sessionId).toBe("session-1");
    expect(event?.nextIndex).toBe(1);
    expect(event?.chunk).toBeInstanceOf(Uint8Array);
    expect(Array.from(event?.chunk ?? [])).toEqual(Array.from(new TextEncoder().encode("hello")));
  });

  it("includes type:output when routing JSON terminal.output notifications", async () => {
    const onData = vi.fn();
    await client.subscribeTerminalOutput({ sessionId: "session-1" }, { onData });

    notifySubscription?.({
      method: "terminal.output",
      payload: { sessionId: "session-1", chunk: "hello" },
    });

    expect(onData).toHaveBeenCalledWith({
      type: "output",
      sessionId: "session-1",
      chunk: "hello",
      nextIndex: 1,
    });
  });

  it("normalizes terminal.exit notifications with type:exit", async () => {
    const onData = vi.fn();
    await client.subscribeTerminalOutput({ sessionId: "session-1" }, { onData });

    // The terminal.exit transport subscription must be registered so the
    // exact-method-match transport can route exit notifications to the
    // session handler (desktop8 regression: exit notifications were dropped).
    const registeredMethods = subscribeTransportMock.mock.calls.map((entry) => entry[0]);
    expect(registeredMethods).toContain("terminal.exit");

    // Route the exit through the terminal.exit subscription listener, as the
    // transport would.
    const exitListenerIndex = subscribeTransportMock.mock.calls.findIndex((entry) => entry[0] === "terminal.exit");
    const exitListener = subscribeTransportMock.mock.calls[exitListenerIndex]?.[2];
    exitListener?.({
      method: "terminal.exit",
      payload: { sessionId: "session-1", exitCode: 0 },
    });

    expect(onData).toHaveBeenCalledWith({
      type: "exit",
      sessionId: "session-1",
      exitCode: 0,
    });
  });

  it("counts restored output so live frames continue after it", async () => {
    transport.call.mockResolvedValueOnce({ output: "restored", running: true });
    const onData = vi.fn();

    await expect(client.readTerminalOutput({ sessionId: "session-1" })).resolves.toEqual({
      nextIndex: 1,
      output: "restored",
      exited: false,
    });
    await client.subscribeTerminalOutput({ sessionId: "session-1" }, { onData });
    notifySubscription?.({ method: "terminal.output", payload: { sessionId: "session-1", chunk: "live" } });

    expect(onData).toHaveBeenCalledWith(expect.objectContaining({ type: "output", nextIndex: 2 }));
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
