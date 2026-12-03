// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalSessionStore } from "../state/terminalSessionStore";

type Handlers = { onHistory: (history: Uint8Array) => void; onOutput: (chunk: Uint8Array) => void; onExit: () => void };

const mocked = vi.hoisted(() => ({
  statusListeners: [] as Array<(status: string) => void>,
  start: vi.fn(),
  subscribe: vi.fn(),
  write: vi.fn(),
  resize: vi.fn(),
  close: vi.fn(),
  showToast: vi.fn(),
  terminals: [] as Array<{
    written: string;
    reset: ReturnType<typeof vi.fn>;
    type: (data: string) => void;
    finishWrites: () => void;
  }>,
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return {
    daemonClient: {
      ...mockDaemonCalls({ "terminal.start": mocked.start }).daemonClient,
      subscribeConnectionStatus: (listener: (status: string) => void) => {
        mocked.statusListeners.push(listener);
        return () => {};
      },
    },
  };
});

vi.mock("../daemon/daemonTerminalClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../daemon/daemonTerminalClient")>()),
  subscribeTerminalOutput: mocked.subscribe,
  writeTerminalInput: mocked.write,
  resizeTerminal: mocked.resize,
  closeDaemonTerminalSession: mocked.close,
}));

vi.mock("@renderer/toast/toastStore", () => ({ showToast: mocked.showToast }));

vi.mock("./terminalAddons", () => ({
  loadTerminalAddons: () => ({ fitAddon: { fit: () => undefined }, searchAddon: {} }),
  createTerminalLinkHandler: () => ({ activate: () => undefined }),
}));

vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 120;
    rows = 30;
    written = "";
    reset = vi.fn();
    private onInput: (data: string) => void = () => undefined;
    private callbacks: Array<() => void> = [];
    constructor() {
      mocked.terminals.push(this);
    }
    open() {}
    dispose() {}
    attachCustomKeyEventHandler() {}
    onTitleChange() {}
    onData(listener: (data: string) => void) {
      this.onInput = listener;
    }
    write(chunk: string | Uint8Array, callback?: () => void) {
      this.written += typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk);
      if (callback) this.callbacks.push(callback);
    }
    type(data: string) {
      this.onInput(data);
    }
    finishWrites() {
      for (const callback of this.callbacks.splice(0)) callback();
    }
  },
}));

const { openTerminal, __resetTerminalSessionServiceForTests } = await import("./terminalSessionService");
const { __resetTerminalRuntimeRegistryForTests, disposeTerminalRuntime } = await import("./terminalRuntimeRegistry");

const bytes = (text: string) => new TextEncoder().encode(text);
const notFound = () => Object.assign(new Error("terminal session not found"), { code: -32004 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The daemon's running sessions and their output so far. */
let running: Record<string, string>;
let handlersBySessionId: Record<string, Handlers>;

function seedSession(patch: { daemonSessionId?: string; launchCommand?: string; agentKind?: string } = {}) {
  terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "ws-1", title: "Terminal", ...patch });
}

function open(tabData: { launchCommand?: string; agentKind?: string } = {}) {
  return openTerminal("tab-1", { workspaceId: "ws-1", ...tabData });
}

function reconnect() {
  for (const status of ["disconnected", "connected"]) {
    for (const listener of mocked.statusListeners) listener(status);
  }
}

const session = () => terminalSessionStore.getState().sessions["tab-1"];
const terminal = () => {
  const created = mocked.terminals[0];
  if (!created) throw new Error("expected a terminal");
  return created;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocked.terminals.length = 0;
  running = {};
  handlersBySessionId = {};
  let startedCount = 0;
  mocked.start.mockImplementation(async () => {
    startedCount += 1;
    const sessionId = `started-${startedCount}`;
    running[sessionId] = "";
    return { sessionId };
  });
  mocked.write.mockResolvedValue(undefined);
  mocked.resize.mockResolvedValue(undefined);
  mocked.close.mockResolvedValue(undefined);
  mocked.subscribe.mockImplementation(async (sessionId: string, handlers: Handlers) => {
    const history = running[sessionId];
    if (history === undefined) throw notFound();
    handlersBySessionId[sessionId] = handlers;
    handlers.onHistory(bytes(history));
    return { stopListening: vi.fn(), unsubscribe: vi.fn() };
  });
});

afterEach(() => {
  __resetTerminalRuntimeRegistryForTests();
  __resetTerminalSessionServiceForTests();
  terminalSessionStore.setState({ sessions: {} });
  vi.restoreAllMocks();
});

describe("connecting a terminal", () => {
  it("starts a session, records its id and runs the launch command", async () => {
    seedSession();
    open({ launchCommand: " codex " });
    await settle();

    expect(mocked.start).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      command: "",
      tabId: "tab-1",
      paneId: "pane-tab-1",
    });
    expect(session()?.daemonSessionId).toBe("started-1");
    expect(mocked.write).toHaveBeenCalledWith({ sessionId: "started-1", data: "codex\r" });
    expect(mocked.resize).toHaveBeenCalledWith({ sessionId: "started-1", cols: 120, rows: 30 });
  });

  it("replaces the shell with an agent, so the tab ends with it", async () => {
    seedSession();
    open({ launchCommand: "codex", agentKind: "codex" });
    await settle();

    expect(mocked.write).toHaveBeenCalledWith({ sessionId: "started-1", data: "exec codex\r" });
  });

  it("shows the output of a session that already runs, without running the command again", async () => {
    running["daemon-1"] = "earlier output";
    seedSession({ daemonSessionId: "daemon-1" });
    open({ launchCommand: "codex" });
    await settle();

    expect(terminal().written).toBe("earlier output");
    expect(mocked.start).not.toHaveBeenCalled();
    expect(mocked.write).not.toHaveBeenCalled();
  });

  it("does not send what xterm answers to replayed output as input", async () => {
    running["daemon-1"] = "\u001b[c";
    seedSession({ daemonSessionId: "daemon-1" });
    open();
    await settle();

    terminal().type("\u001b[?1;2c");
    expect(mocked.write).not.toHaveBeenCalled();

    terminal().finishWrites();
    terminal().type("ls");
    expect(mocked.write).toHaveBeenCalledWith({ sessionId: "daemon-1", data: "ls" });
  });

  it("starts a session when the daemon no longer knows the recorded one", async () => {
    seedSession({ daemonSessionId: "gone" });
    open({ launchCommand: "codex" });
    await settle();

    expect(session()?.daemonSessionId).toBe("started-1");
    expect(mocked.write).toHaveBeenCalledWith({ sessionId: "started-1", data: "codex\r" });
  });

  it("ends the session when its shell exits", async () => {
    seedSession();
    open();
    await settle();

    handlersBySessionId["started-1"]?.onExit();

    expect(session()).toBeUndefined();
  });

  it("closes the session it started when the tab closed meanwhile", async () => {
    seedSession();
    open();
    disposeTerminalRuntime("tab-1");
    await settle();

    expect(mocked.close).toHaveBeenCalledWith({ sessionId: "started-1" });
    expect(mocked.subscribe).not.toHaveBeenCalled();
    expect(mocked.showToast).not.toHaveBeenCalled();
  });

  it("reports a session that cannot start and ends it", async () => {
    mocked.start.mockRejectedValue(new Error("workspace not found"));
    seedSession();
    open();
    await settle();

    expect(mocked.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ severity: "error", message: "workspace not found" }),
    );
    expect(session()).toBeUndefined();
  });
});

describe("reconnecting to the daemon", () => {
  it("shows the whole output again when the session still runs", async () => {
    seedSession();
    open();
    await settle();
    running["started-1"] = "all output";
    reconnect();
    await settle();

    expect(terminal().reset).toHaveBeenCalledOnce();
    expect(terminal().written).toBe("all output");
    expect(mocked.start).toHaveBeenCalledOnce();
  });

  it("starts a session and runs its command again when the daemon restarted", async () => {
    seedSession();
    open({ launchCommand: "codex" });
    await settle();
    running = {};
    reconnect();
    await settle();

    expect(session()?.daemonSessionId).toBe("started-2");
    expect(mocked.write).toHaveBeenLastCalledWith({ sessionId: "started-2", data: "codex\r" });
  });

  it("starts one session when the first attach is still waiting for the connection", async () => {
    let answer: (value: { sessionId: string }) => void = () => undefined;
    mocked.start.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    seedSession();
    open();
    reconnect();
    running["started-1"] = "";
    answer({ sessionId: "started-1" });
    await settle();

    expect(mocked.start).toHaveBeenCalledOnce();
    expect(mocked.subscribe).toHaveBeenCalledOnce();
  });

  it("does nothing on the first connection, or for a session that ended", async () => {
    seedSession();
    open();
    await settle();
    for (const listener of mocked.statusListeners) listener("connected");
    terminalSessionStore.getState().remove("tab-1");
    reconnect();
    await settle();

    expect(mocked.subscribe).toHaveBeenCalledOnce();
    expect(mocked.start).toHaveBeenCalledOnce();
  });
});
