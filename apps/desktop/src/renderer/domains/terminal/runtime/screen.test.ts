// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TerminalScreen } from "./screen";

const mocked = vi.hoisted(() => ({
  fit: vi.fn(),
  startWebgl: vi.fn((_xterm: unknown, _onReload: () => void) => mocked.stopWebgl),
  stopWebgl: vi.fn(),
  refresh: vi.fn(),
  clearTextureAtlas: vi.fn(),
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
const placeholder = document.createElement("div");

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
  screen = new TerminalScreen("tab-1");
  vi.spyOn(screen.hostElement, "getBoundingClientRect").mockImplementation(() => mocked.size as DOMRect);
});

afterEach(() => {
  screen.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("size", () => {
  it("fits to the last size, however close it follows the previous fit", () => {
    screen.show(placeholder);

    changeSize(600, 300);
    vi.advanceTimersByTime(50);
    changeSize(700, 300);
    vi.advanceTimersByTime(20);
    changeSize(800, 300);
    vi.advanceTimersByTime(50);

    expect(mocked.fit).toHaveBeenCalledTimes(2);
  });

  it("does not fit to a pane that is hidden or still being laid out", () => {
    screen.show(placeholder);

    changeSize(0, 0);
    vi.advanceTimersByTime(50);
    changeSize(20, 300);
    vi.advanceTimersByTime(50);

    expect(mocked.fit).not.toHaveBeenCalled();
  });

  it("does not fit a terminal that is hidden meanwhile", () => {
    screen.show(placeholder);
    changeSize(600, 300);
    screen.hide(placeholder);
    vi.advanceTimersByTime(50);

    expect(mocked.fit).not.toHaveBeenCalled();
  });

  it("fits to the WebGL renderer's cells, when it starts and when it is loaded again", () => {
    mocked.size = { width: 600, height: 300 };
    screen.show(placeholder);

    expect(mocked.fit).toHaveBeenCalledOnce();
    expect(mocked.startWebgl.mock.invocationCallOrder[0]).toBeLessThan(mocked.fit.mock.invocationCallOrder[0] ?? 0);

    mocked.startWebgl.mock.calls[0]?.[1]();
    expect(mocked.fit).toHaveBeenCalledTimes(2);
  });
});

describe("showing and hiding", () => {
  it("cannot be used while it is hidden", () => {
    expect(screen.hostElement.hasAttribute("inert")).toBe(true);
    screen.show(placeholder);
    expect(screen.hostElement.hasAttribute("inert")).toBe(false);
    screen.hide(placeholder);
    expect(screen.hostElement.hasAttribute("inert")).toBe(true);
    expect(mocked.stopWebgl).toHaveBeenCalledOnce();
  });

  it("stays shown when an old view goes after a new one took it", () => {
    const next = document.createElement("div");
    screen.show(placeholder);
    screen.show(next);
    screen.hide(placeholder);

    expect(screen.hostElement.hasAttribute("inert")).toBe(false);
    expect(mocked.stopWebgl).not.toHaveBeenCalled();
    expect(mocked.startWebgl).toHaveBeenCalledOnce();
  });

  it("takes the focus it was asked for once it is shown", () => {
    const { textarea } = screen.xterm;
    screen.focus();
    screen.show(placeholder);
    expect(document.activeElement).not.toBe(textarea);

    changeSize(600, 300);
    vi.advanceTimersByTime(50);

    expect(document.activeElement).toBe(textarea);
  });
});

describe("recover", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("does nothing for a terminal that is hidden, has no size or cannot fit", () => {
    mocked.size = { width: 600, height: 300 };
    screen.recover();
    screen.show(placeholder);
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
    screen.show(placeholder);
    mocked.refresh.mockClear();
    mocked.clearTextureAtlas.mockImplementationOnce(() => {
      throw new Error("atlas clear failed");
    });
    screen.recover();

    expect(mocked.refresh).toHaveBeenCalledExactlyOnceWith(0, 29);
  });
});
