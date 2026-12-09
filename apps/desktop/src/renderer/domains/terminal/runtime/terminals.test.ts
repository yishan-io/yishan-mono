// @vitest-environment jsdom
import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalSessionStore } from "../state/terminalSessionStore";

type Handlers = {
  onHistory: (history: Uint8Array) => void;
  onOutput: (chunk: Uint8Array) => void;
  onExit: () => void;
  onLagged: () => void;
};

const mocked = vi.hoisted(() => ({
  start: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  write: vi.fn(),
  resize: vi.fn(),
  close: vi.fn(),
  showToast: vi.fn(),
  terminals: [] as Array<{
    written: string;
    type: (data: string) => void;
    finishWrites: () => void;
    changeSize: (cols: number, rows: number) => void;
    textarea: HTMLTextAreaElement;
  }>,
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "terminal.start": mocked.start, "terminal.stop": mocked.close });
});

vi.mock("./sessionStream", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./sessionStream")>()),
  subscribeTerminalOutput: mocked.subscribe,
  writeTerminalInput: mocked.write,
  resizeTerminal: mocked.resize,
}));

vi.mock("@renderer/toast/toastStore", () => ({ showToast: mocked.showToast }));

vi.mock("./addons", () => ({
  loadTerminalAddons: () => ({ fitAddon: { fit: () => undefined }, searchAddon: {} }),
  startWebgl: () => () => undefined,
  createTerminalLinkHandler: () => ({ activate: () => undefined }),
}));

vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 120;
    rows = 30;
    written = "";
    textarea = document.createElement("textarea");
    changeSize: (cols: number, rows: number) => void = () => undefined;
    private onInput: (data: string) => void = () => undefined;
    private callbacks: Array<() => void> = [];
    constructor() {
      mocked.terminals.push(this);
    }
    open() {}
    dispose() {}
    attachCustomKeyEventHandler() {}
    onResize(listener: () => void) {
      this.changeSize = (cols, rows) => {
        this.cols = cols;
        this.rows = rows;
        listener();
      };
    }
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

const { disposeTerminal, openTerminal, reconnectTerminals, resetTerminalsForTests } = await import("./terminals");

const bytes = (text: string) => new TextEncoder().encode(text);
const notFound = () => Object.assign(new Error("terminal session not found"), { code: -32004 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The daemon's running sessions and their output so far. */
let running: Record<string, string>;
let handlersBySessionId: Record<string, Handlers>;

function seedSession(patch: { daemonSessionId?: string; launchCommand?: string; agentKind?: string } = {}) {
  terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "ws-1", title: "Terminal", ...patch });
}

const open = () => openTerminal("tab-1", document.createElement("div"));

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
  mocked.unsubscribe.mockResolvedValue(undefined);
  mocked.resize.mockResolvedValue(undefined);
  mocked.close.mockResolvedValue(undefined);
  mocked.subscribe.mockImplementation(async (sessionId: string, handlers: Handlers) => {
    const history = running[sessionId];
    if (history === undefined) throw notFound();
    handlersBySessionId[sessionId] = handlers;
    handlers.onHistory(bytes(history));
    return { stopListening: vi.fn(), unsubscribe: mocked.unsubscribe };
  });
});

afterEach(() => {
  resetTerminalsForTests();
  terminalSessionStore.setState({ sessions: {} });
  vi.restoreAllMocks();
});

describe("connecting a terminal", () => {
  it("starts a session, records its id and runs the launch command", async () => {
    seedSession({ launchCommand: " codex " });
    open();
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

  it("names a new session after its command or directory, and keeps the title of one that runs", async () => {
    seedWorkspaces([
      {
        id: "ws-1",
        name: "ws-1",
        projectId: "repo-1",
        sourceBranch: "main",
        branch: "main",
        localPath: "/work/my:project/",
      },
    ]);
    seedSession();
    open();
    await settle();
    expect(session()?.title).toBe("my:project");

    disposeTerminal("tab-1");
    terminalSessionStore.getState().update("tab-1", { title: "vim", launchCommand: "codex" });
    open();
    await settle();
    expect(session()?.title).toBe("vim");
  });

  it("tells the shell every size xterm takes, once there is a session", async () => {
    seedSession();
    open();
    terminal().changeSize(90, 20);
    expect(mocked.resize).not.toHaveBeenCalled();
    await settle();
    expect(mocked.resize).toHaveBeenLastCalledWith({ sessionId: "started-1", cols: 90, rows: 20 });

    terminal().changeSize(100, 25);
    expect(mocked.resize).toHaveBeenLastCalledWith({ sessionId: "started-1", cols: 100, rows: 25 });
  });

  it("takes the size back when the terminal gains focus or gets typed into", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    seedSession();
    open();
    await vi.waitFor(() => expect(mocked.resize).toHaveBeenCalledTimes(1));

    terminal().textarea.dispatchEvent(new Event("focus"));
    expect(mocked.resize).toHaveBeenCalledTimes(2);

    // Typing right after sends no size; typing a second later does.
    terminal().type("a");
    expect(mocked.resize).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 1000);
    terminal().type("b");
    expect(mocked.resize).toHaveBeenCalledTimes(3);
    expect(mocked.resize).toHaveBeenLastCalledWith({ sessionId: "started-1", cols: 120, rows: 30 });
    vi.useRealTimers();
  });

  it("replaces the shell with an agent, so the tab ends with it", async () => {
    seedSession({ launchCommand: "codex", agentKind: "codex" });
    open();
    await settle();

    expect(mocked.write).toHaveBeenCalledWith({ sessionId: "started-1", data: "exec codex\r" });
  });

  it("shows the output of a session that already runs, without running the command again", async () => {
    running["daemon-1"] = "earlier output";
    seedSession({ daemonSessionId: "daemon-1", launchCommand: "codex" });
    open();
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
    terminal().type("\u0003");
    expect(mocked.write).toHaveBeenCalledWith({ sessionId: "daemon-1", data: "\u0003" });

    terminal().finishWrites();
    terminal().type("\u001b[A");
    expect(mocked.write).toHaveBeenCalledWith({ sessionId: "daemon-1", data: "\u001b[A" });
  });

  it("ends a session the daemon no longer knows, without starting another", async () => {
    seedSession({ daemonSessionId: "gone", launchCommand: "codex" });
    open();
    await settle();

    expect(session()).toBeUndefined();
    expect(mocked.start).not.toHaveBeenCalled();
    expect(mocked.showToast).not.toHaveBeenCalled();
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
    disposeTerminal("tab-1");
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
    reconnectTerminals();
    await settle();

    expect(terminal().written).toBe("\u001bcall output");
    expect(mocked.start).toHaveBeenCalledOnce();
  });

  it("ends the session when the daemon no longer knows it", async () => {
    seedSession({ launchCommand: "codex" });
    open();
    await settle();
    running = {};
    reconnectTerminals();
    await settle();

    expect(session()).toBeUndefined();
    expect(mocked.start).toHaveBeenCalledOnce();
    expect(mocked.write).toHaveBeenCalledOnce();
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
    reconnectTerminals();
    running["started-1"] = "";
    answer({ sessionId: "started-1" });
    await settle();

    expect(mocked.start).toHaveBeenCalledOnce();
    expect(mocked.subscribe).toHaveBeenCalledOnce();
  });

  it("does nothing for a session that ended", async () => {
    seedSession();
    open();
    await settle();
    terminalSessionStore.getState().remove("tab-1");
    reconnectTerminals();
    await settle();

    expect(mocked.subscribe).toHaveBeenCalledOnce();
    expect(mocked.start).toHaveBeenCalledOnce();
  });
});

describe("output that comes faster than it can be shown", () => {
  it("ends the old stream, then shows the whole output again and keeps the title", async () => {
    running["daemon-1"] = "start";
    seedSession({ daemonSessionId: "daemon-1" });
    open();
    await settle();
    terminalSessionStore.getState().update("tab-1", { title: "vim" });
    running["daemon-1"] = "start, then much more";

    handlersBySessionId["daemon-1"]?.onLagged();
    handlersBySessionId["daemon-1"]?.onLagged();
    await settle();

    expect(mocked.unsubscribe).toHaveBeenCalledOnce();
    expect(mocked.subscribe).toHaveBeenCalledTimes(2);
    expect(terminal().written).toBe("start\u001bcstart, then much more");
    expect(session()?.title).toBe("vim");
  });

  it("does not start a shell when the session is gone by then", async () => {
    running["daemon-1"] = "";
    seedSession({ daemonSessionId: "daemon-1" });
    open();
    await settle();
    running = {};

    handlersBySessionId["daemon-1"]?.onLagged();
    await settle();

    expect(session()).toBeUndefined();
    expect(mocked.start).not.toHaveBeenCalled();
    expect(mocked.showToast).not.toHaveBeenCalled();
  });

  it("starts again when the terminal's own queue overflows", async () => {
    running["daemon-1"] = "";
    seedSession({ daemonSessionId: "daemon-1" });
    open();
    await settle();

    for (let i = 0; i < 5; i += 1) handlersBySessionId["daemon-1"]?.onOutput(new Uint8Array(1024 * 1024));
    terminal().finishWrites();
    await settle();

    expect(mocked.subscribe).toHaveBeenCalledTimes(2);
  });
});
