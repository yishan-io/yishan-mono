// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TerminalScreen } from "./screen";

const mocked = vi.hoisted(() => ({
  fit: vi.fn(),
  startWebgl: vi.fn((_xterm: unknown, _onReload: () => void) => mocked.stopWebgl),
  stopWebgl: vi.fn(),
  refresh: vi.fn(),
  clearTextureAtlas: vi.fn(),
  wasOpenedInDocument: false,
  size: { width: 0, height: 0 },
}));

vi.mock("./addons", () => ({
  loadTerminalAddons: () => ({ fitAddon: { fit: mocked.fit }, searchAddon: {} }),
  startWebgl: mocked.startWebgl,
  createTerminalLinkHandler: () => ({ activate: () => undefined }),
}));

vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    rows = 30;
    textarea = document.createElement("textarea");
    refresh = mocked.refresh;
    clearTextureAtlas = mocked.clearTextureAtlas;
    open(host: HTMLElement) {
      mocked.wasOpenedInDocument = host.isConnected;
      host.append(this.textarea);
    }
    attachCustomKeyEventHandler() {}
    focus() {
      // The browser gives no focus to an element that is not shown.
      if (mocked.size.width > 0) this.textarea.focus();
    }
    dispose() {}
  },
}));

const observers = new Set<() => void>();
let screen: TerminalScreen;
const view = document.createElement("div");
const nextView = document.createElement("div");
const host = () => document.querySelector(".terminal-host");

function changeSize(width: number, height: number) {
  mocked.size = { width, height };
  for (const report of observers) report();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  observers.clear();
  mocked.size = { width: 0, height: 0 };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        observers.add(this.callback);
      }
      disconnect() {
        observers.delete(this.callback);
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => mocked.size as DOMRect);
  document.body.append(view, nextView);
  screen = new TerminalScreen(view);
});

afterEach(() => {
  screen.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("size", () => {
  it("fits to the last size, however close it follows the previous fit", () => {
    screen.show(view);

    changeSize(600, 300);
    vi.advanceTimersByTime(50);
    changeSize(700, 300);
    vi.advanceTimersByTime(20);
    changeSize(800, 300);
    vi.advanceTimersByTime(50);

    expect(mocked.fit).toHaveBeenCalledTimes(2);
  });

  it("does not fit to a pane that is hidden or still being laid out", () => {
    screen.show(view);

    changeSize(0, 0);
    vi.advanceTimersByTime(50);
    changeSize(20, 300);
    vi.advanceTimersByTime(50);

    expect(mocked.fit).not.toHaveBeenCalled();
  });

  it("does not fit a terminal that is hidden meanwhile", () => {
    screen.show(view);
    changeSize(600, 300);
    screen.hide(view);
    vi.advanceTimersByTime(50);

    expect(mocked.fit).not.toHaveBeenCalled();
  });

  it("fits to the WebGL renderer's cells, when it starts and when it is loaded again", () => {
    mocked.size = { width: 600, height: 300 };
    screen.show(view);

    expect(mocked.fit).toHaveBeenCalledOnce();
    expect(mocked.startWebgl.mock.invocationCallOrder[0]).toBeLessThan(mocked.fit.mock.invocationCallOrder[0] ?? 0);

    mocked.startWebgl.mock.calls[0]?.[1]();
    expect(mocked.fit).toHaveBeenCalledTimes(2);
  });
});

describe("showing and hiding", () => {
  it("opens xterm in the document", () => {
    expect(mocked.wasOpenedInDocument).toBe(true);
  });

  it("moves the same xterm between the views that show it", () => {
    screen.show(view);
    const shown = host();
    screen.hide(view);
    expect(host()).toBeNull();

    screen.show(nextView);
    expect(host()).toBe(shown);
    expect(host()?.parentElement).toBe(nextView);
  });

  it("stays shown when an old view goes after a new one took it", () => {
    screen.show(view);
    screen.show(nextView);
    screen.hide(view);

    expect(host()?.parentElement).toBe(nextView);
  });

  it("takes the focus it was asked for once it is shown", () => {
    const { textarea } = screen.xterm;
    screen.focus();
    screen.show(view);
    expect(document.activeElement).not.toBe(textarea);

    changeSize(600, 300);
    vi.advanceTimersByTime(50);

    expect(document.activeElement).toBe(textarea);
  });

  it("takes focus back when it is shown again after it was hidden with focus", () => {
    const { textarea } = screen.xterm;
    changeSize(600, 300);
    screen.show(view);
    screen.focus();
    expect(document.activeElement).toBe(textarea);

    screen.hide(view);
    expect(document.activeElement).not.toBe(textarea);
    screen.show(view);

    expect(document.activeElement).toBe(textarea);
  });

  it("does not take focus when it is shown again after it was hidden without focus", () => {
    const { textarea } = screen.xterm;
    changeSize(600, 300);
    screen.show(view);
    screen.hide(view);
    screen.show(view);

    expect(document.activeElement).not.toBe(textarea);
  });
});

describe("WebGL", () => {
  const resize = (width: number, height: number) => {
    changeSize(width, height);
    vi.advanceTimersByTime(50);
  };

  it("is used only while the terminal has a size, as a hidden workspace's has none", () => {
    screen.show(view);
    expect(mocked.startWebgl).not.toHaveBeenCalled();

    resize(600, 300);
    expect(mocked.startWebgl).toHaveBeenCalledOnce();

    resize(0, 0);
    vi.advanceTimersByTime(9_999);
    expect(mocked.stopWebgl).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(mocked.stopWebgl).toHaveBeenCalledOnce();

    resize(600, 300);
    expect(mocked.startWebgl).toHaveBeenCalledTimes(2);
  });

  it("is kept when the terminal is hidden shortly", () => {
    mocked.size = { width: 600, height: 300 };
    screen.show(view);
    resize(0, 0);
    vi.advanceTimersByTime(5_000);
    resize(600, 300);
    screen.hide(view);
    vi.advanceTimersByTime(9_000);
    screen.show(nextView);
    vi.advanceTimersByTime(20_000);

    expect(mocked.startWebgl).toHaveBeenCalledOnce();
    expect(mocked.stopWebgl).not.toHaveBeenCalled();
  });

  it("is released after the view is gone, and at once with the terminal", () => {
    mocked.size = { width: 600, height: 300 };
    screen.show(view);
    screen.hide(view);
    vi.advanceTimersByTime(10_000);
    expect(mocked.stopWebgl).toHaveBeenCalledOnce();

    screen.show(view);
    screen.dispose();
    expect(mocked.stopWebgl).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(20_000);
    expect(mocked.stopWebgl).toHaveBeenCalledTimes(2);
  });
});

describe("recover", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("does nothing for a terminal that is hidden, has no size or cannot fit", () => {
    mocked.size = { width: 600, height: 300 };
    screen.recover();
    screen.show(view);
    mocked.refresh.mockClear();
    mocked.fit.mockImplementationOnce(() => {
      throw new Error("fit failed");
    });
    screen.recover();
    mocked.size = { width: 0, height: 0 };
    screen.recover();

    expect(mocked.clearTextureAtlas).not.toHaveBeenCalled();
    expect(mocked.refresh).not.toHaveBeenCalled();
  });

  it("draws the terminal again, also when the atlas cannot be cleared", () => {
    mocked.size = { width: 600, height: 300 };
    screen.show(view);
    mocked.refresh.mockClear();
    mocked.clearTextureAtlas.mockImplementationOnce(() => {
      throw new Error("atlas clear failed");
    });
    screen.recover();

    expect(mocked.refresh).toHaveBeenCalledExactlyOnceWith(0, 29);
  });
});
