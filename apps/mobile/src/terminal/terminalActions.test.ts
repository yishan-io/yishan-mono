import type { TerminalStreamHandlers } from "@yishan-io/core/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({
  client: {},
  resync: new Set<() => void>(),
  streams: {
    writeTerminalInput: vi.fn(),
    resizeTerminal: vi.fn(),
    subscribeTerminalOutput: vi.fn(),
  },
}));

vi.mock("@/connection/connectionActions", () => ({
  getDaemonClient: () => mocked.client,
  subscribeResync: (listener: () => void) => {
    mocked.resync.add(listener);
    return () => mocked.resync.delete(listener);
  },
}));

vi.mock("@yishan-io/core/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@yishan-io/core/daemon")>()),
  createTerminalStreams: () => mocked.streams,
}));

const { watchTerminal } = await import("./terminalActions");

const bytes = (text: string) => new TextEncoder().encode(text);
let handlers: TerminalStreamHandlers[];
const unsubscribe = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  handlers = [];
  mocked.resync.clear();
  mocked.streams.writeTerminalInput.mockReset().mockResolvedValue(undefined);
  mocked.streams.resizeTerminal.mockReset().mockResolvedValue(undefined);
  unsubscribe.mockReset().mockResolvedValue(undefined);
  mocked.streams.subscribeTerminalOutput
    .mockReset()
    .mockImplementation(async (_id: string, next: TerminalStreamHandlers) => {
      handlers.push(next);
      next.onHistory(bytes("history\r\n"));
      return { stopListening: vi.fn(), unsubscribe };
    });
});

afterEach(() => vi.useRealTimers());

function watch() {
  const updates: Array<{ text: string[]; status: string }> = [];
  const terminal = watchTerminal("term-1", (update) =>
    updates.push({
      text: update.lines.map((line) =>
        line.spans
          .map((span) => span.text)
          .join("")
          .trimEnd(),
      ),
      status: update.status,
    }),
  );
  return { terminal, last: () => updates.at(-1) };
}

describe("watchTerminal", () => {
  it("shows the history, then live output", async () => {
    const { last } = watch();
    await vi.runAllTimersAsync();
    handlers[0]?.onOutput(bytes("live"));
    await vi.runAllTimersAsync();
    expect(last()?.status).toBe("running");
    expect(last()?.text.slice(0, 2)).toEqual(["history", "live"]);
  });

  it("sizes the PTY to the phone, and takes the size back when typing a second later", async () => {
    const { terminal } = watch();
    await vi.runAllTimersAsync();
    terminal.resize(50, 20);
    expect(mocked.streams.resizeTerminal).toHaveBeenLastCalledWith({ sessionId: "term-1", cols: 50, rows: 20 });
    const sizes = mocked.streams.resizeTerminal.mock.calls.length;

    terminal.send("y");
    expect(mocked.streams.resizeTerminal).toHaveBeenCalledTimes(sizes);
    vi.setSystemTime(Date.now() + 1000);
    terminal.send("\r");
    expect(mocked.streams.resizeTerminal).toHaveBeenCalledTimes(sizes + 1);
    expect(mocked.streams.writeTerminalInput.mock.calls.map(([input]) => input.data)).toEqual(["y", "\r"]);
  });

  it("subscribes again after the connection came back or the phone fell behind", async () => {
    watch();
    await vi.runAllTimersAsync();
    for (const listener of mocked.resync) listener();
    await vi.runAllTimersAsync();
    handlers[1]?.onLagged();
    await vi.runAllTimersAsync();
    expect(mocked.streams.subscribeTerminalOutput).toHaveBeenCalledTimes(3);
  });

  it("reports an ended terminal and sends nothing to it", async () => {
    const { terminal, last } = watch();
    await vi.runAllTimersAsync();
    handlers[0]?.onExit();
    await vi.runAllTimersAsync();
    terminal.send("ls\r");
    expect(last()?.status).toBe("exited");
    expect(mocked.streams.writeTerminalInput).not.toHaveBeenCalled();
  });

  it("stops the stream when disposed", async () => {
    const { terminal } = watch();
    await vi.runAllTimersAsync();
    terminal.dispose();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
