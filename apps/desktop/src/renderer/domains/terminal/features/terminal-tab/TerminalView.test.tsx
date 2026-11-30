// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetTerminalRuntimeRegistryForTests,
  attachTerminalRuntime,
  detachTerminalRuntime,
  ensureTerminalRuntime,
  forceFitTerminalRuntimes,
  getTerminalRuntime,
  recoverAttachedTerminalRuntime,
} from "../../../../domains/terminal/runtime/terminalRuntimeRegistry";
import { __resetTerminalSessionServiceForTests } from "../../../../domains/terminal/runtime/terminalSessionService";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { TerminalView } from "./TerminalView";

type TerminalOutputEvent =
  | { type: "output"; sessionId: string; chunk: string | Uint8Array; nextIndex: number }
  | { type: "exit"; sessionId: string; exitCode: number | null; signalCode: string | number | null };

const mocked = vi.hoisted(() => {
  const subscriptions = new Map<string, { onData: (event: TerminalOutputEvent) => void }>();
  const createTerminalSession = vi.fn();
  const listTerminalSessions = vi.fn().mockResolvedValue([]);
  const readTerminalOutput = vi.fn();
  const resizeTerminal = vi.fn();
  const subscribeTerminalOutput = vi.fn(
    async (input: {
      sessionId: string;
      onData: (event: TerminalOutputEvent) => void;
    }) => {
      subscriptions.set(input.sessionId, { onData: input.onData });
      return {
        unsubscribe: () => {
          subscriptions.delete(input.sessionId);
        },
      };
    },
  );
  const writeTerminalInput = vi.fn().mockResolvedValue({ ok: true });
  const xtermFocus = vi.fn();
  const xtermClear = vi.fn();
  const xtermReset = vi.fn();
  const xtermClearTextureAtlas = vi.fn();
  const xtermRefresh = vi.fn();
  const xtermWrite = vi.fn((_chunk: string | Uint8Array, callback?: () => void) => {
    callback?.();
  });
  const fitTerminal = vi.fn();
  const selectTab = vi.fn();
  const searchAddon = {
    findNext: vi.fn(),
    findPrevious: vi.fn(),
    clearDecorations: vi.fn(),
    clearActiveDecoration: vi.fn(),
  };
  let terminalCustomKeyEventHandler: ((event: KeyboardEvent) => boolean) | undefined;
  const terminalDataHandlers: Array<((data: string) => void) | undefined> = [];
  const terminalTitleHandlers: Array<((title: string) => void) | undefined> = [];
  const loadTerminalAddons = vi.fn(() => ({
    fitAddon: {
      fit: fitTerminal,
    },
    searchAddon,
  }));

  return {
    createTerminalSession,
    listTerminalSessions,
    readTerminalOutput,
    resizeTerminal,
    subscribeTerminalOutput,
    writeTerminalInput,
    xtermFocus,
    xtermClear,
    xtermReset,
    xtermClearTextureAtlas,
    xtermRefresh,
    xtermWrite,
    fitTerminal,
    selectTab,
    searchAddon,
    loadTerminalAddons,
    setTerminalCustomKeyEventHandler: (handler: ((event: KeyboardEvent) => boolean) | undefined) => {
      terminalCustomKeyEventHandler = handler;
    },
    dispatchTerminalKeyEvent: (type: "keydown" | "keypress" | "keyup", input: KeyboardEventInit) =>
      terminalCustomKeyEventHandler?.(new KeyboardEvent(type, input)),
    emitTerminalInput: (data: string, terminalIndex = terminalDataHandlers.length - 1) => {
      terminalDataHandlers[terminalIndex]?.(data);
    },
    emitTerminalTitle: (title: string, terminalIndex = terminalTitleHandlers.length - 1) => {
      terminalTitleHandlers[terminalIndex]?.(title);
    },
    emitTerminalEvent: (sessionId: string, event: TerminalOutputEvent) => {
      subscriptions.get(sessionId)?.onData(event);
    },
    addTerminalDataHandler: (handler: (data: string) => void) => {
      terminalDataHandlers.push(handler);
      return terminalDataHandlers.length - 1;
    },
    removeTerminalDataHandler: (handlerIndex: number) => {
      terminalDataHandlers[handlerIndex] = undefined;
    },
    clearTerminalDataHandlers: () => {
      terminalDataHandlers.length = 0;
      terminalTitleHandlers.length = 0;
    },
    addTerminalTitleHandler: (handler: (title: string) => void) => {
      terminalTitleHandlers.push(handler);
      return terminalTitleHandlers.length - 1;
    },
    removeTerminalTitleHandler: (handlerIndex: number) => {
      terminalTitleHandlers[handlerIndex] = undefined;
    },
  };
});

vi.mock("@renderer/domains/workbench", async () => {
  const { createFixedRuntimeLayer } = await import("../../../../domains/workbench/runtime/runtimeSurfaceLayer");
  return {
    TAB_FOCUS_REQUEST_EVENT: "yishan-tab-focus-request",
    createFixedRuntimeLayer,
    setSelectedTab: mocked.selectTab,
  };
});

vi.mock("../../../../domains/terminal/daemon/daemonTerminalClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../domains/terminal/daemon/daemonTerminalClient")>();
  const closeSession = vi.fn().mockResolvedValue(undefined);
  return {
    ...actual,
    terminalRpc: () => ({
      createSession: mocked.createTerminalSession,
      listSessions: mocked.listTerminalSessions,
      readOutput: mocked.readTerminalOutput,
      resize: mocked.resizeTerminal,
      subscribeOutput: (input: { sessionId: string }, handlers: object) =>
        mocked.subscribeTerminalOutput({ sessionId: input.sessionId, ...handlers } as never),
      writeInput: mocked.writeTerminalInput,
      closeSession,
    }),
  };
});

vi.mock("../../../../domains/workspace/state/workspaceLifecycleNoticeStore", () => ({
  enqueueWorkspaceErrorNotice: vi.fn(),
}));

vi.mock("@xterm/xterm", () => {
  class FakeTerminal {
    cols = 120;
    rows = 30;
    textarea: HTMLTextAreaElement;
    private onDataHandler: ((data: string) => void) | undefined;
    private onDataHandlerIndex: number | undefined;
    private onTitleChangeHandlerIndex: number | undefined;

    constructor() {
      this.textarea = document.createElement("textarea");
    }

    open(parent: HTMLElement) {
      parent.appendChild(this.textarea);
    }
    reset() {
      mocked.xtermReset();
    }
    clearTextureAtlas() {
      mocked.xtermClearTextureAtlas();
    }
    refresh(start: number, end: number) {
      mocked.xtermRefresh(start, end);
    }
    clear() {
      mocked.xtermClear();
    }
    writeln() {}
    write(chunk: string | Uint8Array, callback?: () => void) {
      mocked.xtermWrite(chunk, callback);
    }
    paste(data: string) {
      this.onDataHandler?.(data);
    }
    dispose() {}
    focus() {
      this.textarea.focus();
      mocked.xtermFocus();
    }
    attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) {
      mocked.setTerminalCustomKeyEventHandler(handler);
    }
    onData(handler: (data: string) => void) {
      this.onDataHandler = handler;
      this.onDataHandlerIndex = mocked.addTerminalDataHandler(handler);
      return {
        dispose: () => {
          this.onDataHandler = undefined;
          if (this.onDataHandlerIndex !== undefined) {
            mocked.removeTerminalDataHandler(this.onDataHandlerIndex);
          }
        },
      };
    }
    onTitleChange(handler: (title: string) => void) {
      this.onTitleChangeHandlerIndex = mocked.addTerminalTitleHandler(handler);
      return {
        dispose: () => {
          if (this.onTitleChangeHandlerIndex !== undefined) {
            mocked.removeTerminalTitleHandler(this.onTitleChangeHandlerIndex);
          }
        },
      };
    }
  }

  return {
    Terminal: FakeTerminal,
  };
});

vi.mock("../../../../domains/terminal/runtime/terminalAddons", () => ({
  loadTerminalAddons: mocked.loadTerminalAddons,
  createTerminalLinkHandler: () => ({ activate: () => undefined }),
}));

afterEach(() => {
  cleanup();
  terminalSessionStore.setState(initialSessionState, true);
  __resetTerminalRuntimeRegistryForTests();
  __resetTerminalSessionServiceForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  mocked.setTerminalCustomKeyEventHandler(undefined);
  mocked.clearTerminalDataHandlers();
  vi.clearAllMocks();
});

function stubTerminalBrowserApis(): void {
  class MockResizeObserver {
    observe() {}
    disconnect() {}
  }

  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
}

function stubAsyncTerminalBrowserApis(): FrameRequestCallback[] {
  const animationFrames: FrameRequestCallback[] = [];
  class MockResizeObserver {
    observe() {}
    disconnect() {}
  }

  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    animationFrames.push(callback);
    return animationFrames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  return animationFrames;
}

function createDomRect(width: number, height: number): DOMRect {
  return {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect;
}

const initialSessionState = terminalSessionStore.getState();

/** Seeds the workspace and the terminal sessions the view renders; defaults to one session. */
function seedTerminalSessions(
  sessions: Array<{ id: string; title?: string; launchCommand?: string }> = [{ id: "terminal-tab-1" }],
): void {
  seedWorkspaces([
    {
      id: "workspace-1",
      name: "Workspace 1",
      title: "Workspace 1",
      sourceBranch: "origin/main",
      branch: "main",
      summaryId: "summary-1",
      repoId: "repo-1",
      worktreePath: "/tmp/workspace-1",
    },
  ]);
  terminalSessionStore.setState(initialSessionState, true);
  for (const session of sessions) {
    terminalSessionStore.getState().add({
      id: session.id,
      workspaceId: "workspace-1",
      title: session.title ?? "Terminal",
      launchCommand: session.launchCommand,
    });
  }
}

const sessionTitle = (id: string) => terminalSessionStore.getState().sessions[id]?.title;

describe("TerminalView", () => {
  it("activates the tab when the xterm host is clicked", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-host-click",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    const hostElement = getTerminalRuntime("terminal-tab-1")?.hostElement;
    expect(hostElement).toBeTruthy();
    if (!hostElement) {
      throw new Error("Expected terminal host element");
    }

    fireEvent.mouseDown(hostElement);
    expect(mocked.selectTab).toHaveBeenCalledWith("terminal-tab-1");
  });

  it("ends the session when websocket reports session exited", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-1",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        tabId: "terminal-tab-1",
        paneId: "pane-terminal-tab-1",
      });
    });
    await waitFor(() => {
      expect(mocked.subscribeTerminalOutput).toHaveBeenCalled();
    });

    mocked.emitTerminalEvent("session-1", {
      type: "exit",
      sessionId: "session-1",
      exitCode: 0,
      signalCode: null,
    });

    expect(terminalSessionStore.getState().sessions["terminal-tab-1"]).toBeUndefined();
  });

  it("runs launch command without exec for regular terminal tabs", async () => {
    seedTerminalSessions([{ id: "terminal-tab-2", title: "Codex", launchCommand: "codex" }]);
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-2",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-2" />);
    await waitFor(() => {
      expect(mocked.writeTerminalInput).toHaveBeenCalledWith({
        sessionId: "session-2",
        data: "codex\r",
      });
    });
    expect(sessionTitle("terminal-tab-2")).toBe("codex");
  });

  it("marks the session viewed while mounted in a focused visible window", () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({ sessionId: "session-viewed", cols: 120, rows: 30 });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });
    stubTerminalBrowserApis();
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(true);

    try {
      const view = render(<TerminalView tabId="terminal-tab-1" />);
      expect(terminalSessionStore.getState().viewedSessionIds).toEqual({ "terminal-tab-1": true });

      hasFocus.mockReturnValue(false);
      window.dispatchEvent(new Event("blur"));
      expect(terminalSessionStore.getState().viewedSessionIds).toEqual({});

      hasFocus.mockReturnValue(true);
      window.dispatchEvent(new Event("focus"));
      expect(terminalSessionStore.getState().viewedSessionIds).toEqual({ "terminal-tab-1": true });

      view.unmount();
      expect(terminalSessionStore.getState().viewedSessionIds).toEqual({});
    } finally {
      hasFocus.mockRestore();
    }
  });

  it("updates terminal tab title from xterm title changes", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-title",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    mocked.emitTerminalTitle("git status");

    expect(sessionTitle("terminal-tab-1")).toBe("git status");
  });

  it("strips terminal control sequences from xterm titles", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-escaped-title",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    mocked.emitTerminalTitle("\u001b[31mpnpm test\u001b[0m\u0007");

    expect(sessionTitle("terminal-tab-1")).toBe("pnpm test");
  });

  it("uses workspace directory title until xterm provides a title", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-default-title",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    expect(sessionTitle("terminal-tab-1")).toBe("workspace-1");
    expect(sessionTitle("terminal-tab-1")).not.toBe("");
  });

  it("ignores terminal OSC output titles", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-osc-title",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.subscribeTerminalOutput).toHaveBeenCalled();
    });

    mocked.emitTerminalEvent("session-osc-title", {
      type: "output",
      sessionId: "session-osc-title",
      chunk: "\u001b]0;zhex@mac:/Users/zhex/code/work/vestin/yishan\u0007",
      nextIndex: 1,
    });

    expect(sessionTitle("terminal-tab-1")).not.toBe("yishan");
  });

  it("drains queued live terminal output chunks without frame gaps", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-output",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    const animationFrames = stubAsyncTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    while (animationFrames.length > 0) {
      animationFrames.shift()?.(0);
    }
    await waitFor(() => {
      expect(mocked.subscribeTerminalOutput).toHaveBeenCalled();
    });
    mocked.xtermWrite.mockClear();

    mocked.emitTerminalEvent("session-output", {
      type: "output",
      sessionId: "session-output",
      chunk: "hel",
      nextIndex: 1,
    });
    mocked.emitTerminalEvent("session-output", {
      type: "output",
      sessionId: "session-output",
      chunk: "lo",
      nextIndex: 2,
    });

    while (animationFrames.length > 0) {
      animationFrames.shift()?.(0);
    }

    expect(mocked.xtermWrite).toHaveBeenCalledTimes(2);
    expect(mocked.xtermWrite).toHaveBeenNthCalledWith(1, "hel", expect.any(Function));
    expect(mocked.xtermWrite).toHaveBeenNthCalledWith(2, "lo", expect.any(Function));
    expect(animationFrames).toHaveLength(0);
    expect(mocked.xtermClearTextureAtlas).not.toHaveBeenCalled();
  });

  it("flushes output queued while xterm write is in flight immediately after completion", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-output-queued",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    const animationFrames = stubAsyncTerminalBrowserApis();
    let completeFirstWrite: (() => void) | undefined;
    mocked.xtermWrite.mockImplementationOnce((_chunk, callback) => {
      completeFirstWrite = callback;
    });

    render(<TerminalView tabId="terminal-tab-1" />);
    while (animationFrames.length > 0) {
      animationFrames.shift()?.(0);
    }
    await waitFor(() => {
      expect(mocked.subscribeTerminalOutput).toHaveBeenCalled();
    });
    mocked.xtermWrite.mockClear();

    mocked.emitTerminalEvent("session-output-queued", {
      type: "output",
      sessionId: "session-output-queued",
      chunk: "h",
      nextIndex: 1,
    });
    mocked.emitTerminalEvent("session-output-queued", {
      type: "output",
      sessionId: "session-output-queued",
      chunk: "i",
      nextIndex: 2,
    });

    expect(mocked.xtermWrite).toHaveBeenCalledTimes(1);
    expect(mocked.xtermWrite).toHaveBeenNthCalledWith(1, "h", expect.any(Function));

    completeFirstWrite?.();

    expect(mocked.xtermWrite).toHaveBeenCalledTimes(2);
    expect(mocked.xtermWrite).toHaveBeenNthCalledWith(2, "i", expect.any(Function));
    expect(animationFrames).toHaveLength(0);
    expect(mocked.xtermClearTextureAtlas).not.toHaveBeenCalled();
  });

  it("truncates long command titles and keeps terminal tabs independent", async () => {
    seedTerminalSessions([{ id: "terminal-tab-1" }, { id: "terminal-tab-2" }]);
    mocked.createTerminalSession
      .mockResolvedValueOnce({ sessionId: "session-title-1", cols: 120, rows: 30 })
      .mockResolvedValueOnce({ sessionId: "session-title-2", cols: 120, rows: 30 });
    mocked.readTerminalOutput
      .mockResolvedValueOnce({ nextIndex: 0, chunks: [], exited: false, exitCode: null, signalCode: null })
      .mockResolvedValueOnce({ nextIndex: 0, chunks: [], exited: false, exitCode: null, signalCode: null });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(
      <>
        <TerminalView tabId="terminal-tab-1" />
        <TerminalView tabId="terminal-tab-2" />
      </>,
    );
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalledTimes(2);
    });

    mocked.emitTerminalTitle("pnpm test --filter apps/desktop -- --runInBand", 0);
    mocked.emitTerminalTitle("bun lint", 1);

    expect(sessionTitle("terminal-tab-1")).toBe("pnpm test --filter apps/desktop…");
    expect(sessionTitle("terminal-tab-2")).toBe("bun lint");
  });

  it("keeps the session when attach resolves after unmount", async () => {
    seedTerminalSessions();

    let resolveCreate: ((value: { sessionId: string; cols: number; rows: number }) => void) | undefined;
    const createPromise = new Promise<{ sessionId: string; cols: number; rows: number }>((resolve) => {
      resolveCreate = resolve;
    });
    mocked.createTerminalSession.mockReturnValueOnce(createPromise);
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: true,
      exitCode: 0,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    const view = render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    view.unmount();
    resolveCreate?.({
      sessionId: "session-after-unmount",
      cols: 120,
      rows: 30,
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(terminalSessionStore.getState().sessions["terminal-tab-1"]).toBeDefined();
  });

  it("handles attach errors without unhandled rejection", async () => {
    seedTerminalSessions();
    const attachError = new Error("attach failed");
    mocked.createTerminalSession.mockRejectedValueOnce(attachError);

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith(
        "[TerminalRegistry] Failed to init terminal session lifecycle",
        attachError,
      );
    });

    errorSpy.mockRestore();
  });

  it("opens terminal search, navigates matches, and clears highlights", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-search-1",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    render(<TerminalView tabId="terminal-tab-1" />);
    const terminalInput = document.querySelector("textarea");
    terminalInput?.focus();
    fireEvent.keyDown(document, { key: "f", ctrlKey: true });

    const searchInput = await screen.findByLabelText("Search terminal output");
    fireEvent.change(searchInput, { target: { value: "error" } });

    await waitFor(() => {
      expect(mocked.searchAddon.findNext).toHaveBeenCalledWith("error", {
        caseSensitive: false,
        regex: false,
        wholeWord: false,
        incremental: true,
      });
    });

    fireEvent.keyDown(searchInput, { key: "Enter" });
    expect(mocked.searchAddon.findNext).toHaveBeenLastCalledWith("error", {
      caseSensitive: false,
      regex: false,
      wholeWord: false,
      incremental: true,
    });

    fireEvent.keyDown(searchInput, { key: "Enter", shiftKey: true });
    expect(mocked.searchAddon.findPrevious).toHaveBeenCalledWith("error", {
      caseSensitive: false,
      regex: false,
      wholeWord: false,
      incremental: true,
    });

    fireEvent.keyDown(searchInput, { key: "Escape" });
    expect(mocked.searchAddon.clearDecorations).toHaveBeenCalled();
    expect(mocked.searchAddon.clearActiveDecoration).toHaveBeenCalled();
    expect(screen.queryByLabelText("Search terminal output")).toBeNull();
  });

  it("focuses xterm when requested", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-focus",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    const view = render(<TerminalView tabId="terminal-tab-1" focusRequestKey={0} />);
    expect(mocked.xtermFocus).not.toHaveBeenCalled();

    view.rerender(<TerminalView tabId="terminal-tab-1" focusRequestKey={1} />);

    expect(mocked.xtermFocus).toHaveBeenCalledTimes(1);
  });

  it("retries wake recovery after a narrow-but-sane focus rect", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-wake-focus",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    const animationFrames = stubAsyncTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.subscribeTerminalOutput).toHaveBeenCalled();
    });

    const runtime = getTerminalRuntime("terminal-tab-1");
    expect(runtime).not.toBeNull();
    if (!runtime) {
      return;
    }

    const stableHostRect = createDomRect(640, 360);
    const hostRectSequence = [createDomRect(60, 200), stableHostRect];
    let hostRectIndex = 0;
    vi.spyOn(runtime.hostElement, "getBoundingClientRect").mockImplementation(() => {
      return hostRectSequence[Math.min(hostRectIndex++, hostRectSequence.length - 1)] ?? stableHostRect;
    });

    const scheduledTimeouts: Array<{ callback: () => void; delayMs: number } | null> = [];
    vi.stubGlobal("setTimeout", (callback: () => void, delayMs?: number) => {
      scheduledTimeouts.push({ callback, delayMs: Number(delayMs ?? 0) });
      return scheduledTimeouts.length - 1;
    });
    vi.stubGlobal("clearTimeout", (timeoutId: number) => {
      scheduledTimeouts[timeoutId] = null;
    });

    mocked.resizeTerminal.mockClear();
    mocked.fitTerminal.mockClear();

    // Clear pending animation frames from initial mount (e.g., attach safety-fit)
    // before testing wake recovery frame counts.
    animationFrames.length = 0;

    window.dispatchEvent(new FocusEvent("focus"));
    expect(mocked.fitTerminal).toHaveBeenCalledTimes(1);
    expect(mocked.resizeTerminal).toHaveBeenCalledTimes(1);
    expect(animationFrames).toHaveLength(1);
    expect(scheduledTimeouts).toHaveLength(2);

    animationFrames.shift()?.(0);
    expect(mocked.fitTerminal).toHaveBeenCalledTimes(2);

    const firstRetryTimeout = scheduledTimeouts.find((scheduledTimeout) => scheduledTimeout?.delayMs === 100);
    expect(firstRetryTimeout).toBeTruthy();
    firstRetryTimeout?.callback();

    expect(mocked.fitTerminal).toHaveBeenCalledTimes(3);
    expect(mocked.resizeTerminal).toHaveBeenCalledTimes(1);
    expect(mocked.resizeTerminal).toHaveBeenCalledWith({
      sessionId: "session-wake-focus",
      cols: 120,
      rows: 30,
    });

    const delayedRetryTimeout = scheduledTimeouts.find((scheduledTimeout) => scheduledTimeout?.delayMs === 300);
    expect(delayedRetryTimeout).toBeTruthy();
    delayedRetryTimeout?.callback();
    expect(mocked.fitTerminal).toHaveBeenCalledTimes(4);
    expect(mocked.xtermClearTextureAtlas).toHaveBeenCalledTimes(4);
    expect(mocked.xtermRefresh).toHaveBeenCalledTimes(4);
  });

  it("recovers the terminal immediately when the document becomes visible with a sane rect", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-wake-visible",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    const animationFrames = stubAsyncTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.subscribeTerminalOutput).toHaveBeenCalled();
    });

    const runtime = getTerminalRuntime("terminal-tab-1");
    expect(runtime).not.toBeNull();
    if (!runtime) {
      return;
    }

    vi.spyOn(runtime.hostElement, "getBoundingClientRect").mockReturnValue(createDomRect(640, 360));
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");

    forceFitTerminalRuntimes([runtime.tabId]);
    expect(mocked.xtermClearTextureAtlas).not.toHaveBeenCalled();

    mocked.resizeTerminal.mockClear();
    mocked.fitTerminal.mockClear();

    // Clear pending animation frames from initial mount (e.g., attach safety-fit)
    // before testing visibility recovery frame counts.
    animationFrames.length = 0;

    document.dispatchEvent(new Event("visibilitychange"));

    expect(mocked.fitTerminal).toHaveBeenCalledTimes(1);
    expect(mocked.resizeTerminal).not.toHaveBeenCalled();
    expect(mocked.xtermClearTextureAtlas).toHaveBeenCalledTimes(1);
    expect(mocked.xtermRefresh).toHaveBeenCalledWith(0, 29);
    expect(mocked.xtermClearTextureAtlas.mock.invocationCallOrder[0]).toBeLessThan(
      mocked.xtermRefresh.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mocked.xtermClear).not.toHaveBeenCalled();
    expect(mocked.xtermReset).not.toHaveBeenCalled();
    expect(mocked.xtermWrite).not.toHaveBeenCalled();
    expect(mocked.writeTerminalInput).not.toHaveBeenCalled();
    expect(animationFrames).toHaveLength(1);
  });

  it("releases macOS Cmd+W from terminal key handling for renderer tab close", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-mac-close",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)");

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    const handled = mocked.dispatchTerminalKeyEvent("keydown", { key: "w", metaKey: true });
    expect(handled).toBe(false);
  });

  it("keeps Ctrl+W handled by terminal key forwarding", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-ctrl-w",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    const handled = mocked.dispatchTerminalKeyEvent("keydown", { key: "w", ctrlKey: true });
    expect(handled).toBe(true);
  });

  it("clears terminal output for macOS Cmd+K without closing the session", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-cmd-k",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)");

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    const handled = mocked.dispatchTerminalKeyEvent("keydown", { key: "k", metaKey: true });

    expect(handled).toBe(false);
    expect(mocked.xtermClear).toHaveBeenCalledTimes(1);
    expect(mocked.writeTerminalInput).not.toHaveBeenCalled();
    expect(terminalSessionStore.getState().sessions["terminal-tab-1"]).toBeDefined();
  });

  it("forwards Shift+Enter as line feed input for multiline agent composition", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-shift-enter",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    class MockResizeObserver {
      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    const handled = mocked.dispatchTerminalKeyEvent("keydown", { key: "Enter", shiftKey: true });
    expect(handled).toBe(false);
    await waitFor(() => {
      expect(mocked.writeTerminalInput).toHaveBeenCalledWith({
        sessionId: "session-shift-enter",
        data: "\n",
      });
    });

    const secondHandled = mocked.dispatchTerminalKeyEvent("keydown", { key: "Enter", shiftKey: true });
    expect(secondHandled).toBe(false);
    await waitFor(() => {
      expect(mocked.writeTerminalInput).toHaveBeenCalledTimes(2);
    });

    const keypressHandled = mocked.dispatchTerminalKeyEvent("keypress", { key: "Enter", shiftKey: true });
    const keyupHandled = mocked.dispatchTerminalKeyEvent("keyup", { key: "Enter", shiftKey: true });

    expect(keypressHandled).toBe(false);
    expect(keyupHandled).toBe(false);
    expect(mocked.writeTerminalInput).toHaveBeenCalledTimes(2);
  });

  it("sends single ASCII key input as string and renders only PTY echo", async () => {
    seedTerminalSessions();
    mocked.createTerminalSession.mockResolvedValueOnce({
      sessionId: "session-ascii-input",
      cols: 120,
      rows: 30,
    });
    mocked.readTerminalOutput.mockResolvedValueOnce({
      nextIndex: 0,
      chunks: [],
      exited: false,
      exitCode: null,
      signalCode: null,
    });
    mocked.resizeTerminal.mockResolvedValue({ ok: true });

    stubTerminalBrowserApis();

    render(<TerminalView tabId="terminal-tab-1" />);
    await waitFor(() => {
      expect(mocked.createTerminalSession).toHaveBeenCalled();
    });

    mocked.emitTerminalInput("a");

    expect(mocked.writeTerminalInput).toHaveBeenCalledWith({
      sessionId: "session-ascii-input",
      data: "a",
    });
    expect(mocked.xtermWrite).not.toHaveBeenCalledWith("a", expect.any(Function));
    mocked.xtermWrite.mockClear();

    mocked.emitTerminalEvent("session-ascii-input", {
      type: "output",
      sessionId: "session-ascii-input",
      chunk: new Uint8Array([0x61]),
      nextIndex: 1,
    });

    expect(mocked.xtermWrite).toHaveBeenCalledWith(new Uint8Array([0x61]), expect.any(Function));
  });
});

describe("terminal recovery texture atlas", () => {
  it("does not clear the atlas for missing, idle, invalid, detached, or failed-fit runtimes", () => {
    stubAsyncTerminalBrowserApis();
    expect(recoverAttachedTerminalRuntime("missing")).toBe(false);
    const runtime = ensureTerminalRuntime("atlas-guards");
    expect(recoverAttachedTerminalRuntime(runtime.tabId)).toBe(false);
    const placeholder = document.createElement("div");
    attachTerminalRuntime(runtime.tabId, placeholder);
    vi.spyOn(runtime.hostElement, "getBoundingClientRect").mockReturnValue(createDomRect(0, 0));
    expect(recoverAttachedTerminalRuntime(runtime.tabId)).toBe(false);
    vi.spyOn(runtime.hostElement, "getBoundingClientRect").mockReturnValue(createDomRect(640, 360));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocked.fitTerminal.mockImplementationOnce(() => {
      throw new Error("fit failed");
    });
    expect(recoverAttachedTerminalRuntime(runtime.tabId)).toBe(false);
    detachTerminalRuntime(runtime.tabId, placeholder);
    expect(recoverAttachedTerminalRuntime(runtime.tabId)).toBe(false);
    expect(mocked.xtermClearTextureAtlas).not.toHaveBeenCalled();
    expect(mocked.xtermRefresh).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("logs atlas clear errors and still refreshes without changing terminal text", () => {
    stubAsyncTerminalBrowserApis();
    const runtime = ensureTerminalRuntime("atlas-error");
    attachTerminalRuntime(runtime.tabId, document.createElement("div"));
    vi.spyOn(runtime.hostElement, "getBoundingClientRect").mockReturnValue(createDomRect(640, 360));
    const atlasError = new Error("atlas clear failed");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocked.xtermClearTextureAtlas.mockImplementationOnce(() => {
      throw atlasError;
    });

    expect(recoverAttachedTerminalRuntime(runtime.tabId)).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith(
      "[TerminalRegistry] Failed to clear terminal texture atlas after background restore",
      atlasError,
    );
    expect(mocked.xtermRefresh).toHaveBeenCalledWith(0, 29);
    expect(mocked.xtermClear).not.toHaveBeenCalled();
    expect(mocked.xtermReset).not.toHaveBeenCalled();
    expect(mocked.xtermWrite).not.toHaveBeenCalled();
    expect(mocked.writeTerminalInput).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
