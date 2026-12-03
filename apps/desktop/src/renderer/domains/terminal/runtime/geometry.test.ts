// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disconnectResizeObserver, focusIfPending, setupResizeObserver } from "./geometry";
import type { TerminalRuntimeEntry } from "./runtimeTypes";

let reportSize: () => void = () => undefined;
let size = { width: 0, height: 0 };
const fit = vi.fn();

function createEntry(): TerminalRuntimeEntry {
  const textarea = document.createElement("textarea");
  const hostElement = document.createElement("div");
  hostElement.append(textarea);
  document.body.append(hostElement);
  vi.spyOn(hostElement, "getBoundingClientRect").mockImplementation(() => size as DOMRect);
  return {
    state: "attached",
    hostElement,
    fitAddon: { fit },
    // The browser gives no focus to an element that is not shown.
    terminal: { textarea, focus: () => size.width > 0 && textarea.focus() },
    resizeObserver: null,
    pendingFocus: false,
  } as unknown as TerminalRuntimeEntry;
}

function changeSize(width: number, height: number) {
  size = { width, height };
  reportSize();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  size = { width: 0, height: 0 };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        reportSize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("setupResizeObserver", () => {
  it("fits to the last size, however close it follows the previous fit", () => {
    setupResizeObserver(createEntry());

    changeSize(600, 300);
    vi.advanceTimersByTime(50);
    changeSize(700, 300);
    vi.advanceTimersByTime(20);
    changeSize(800, 300);
    vi.advanceTimersByTime(50);

    expect(fit).toHaveBeenCalledTimes(2);
  });

  it("does not fit to a pane that is hidden or still being laid out", () => {
    setupResizeObserver(createEntry());

    changeSize(0, 0);
    vi.advanceTimersByTime(50);
    changeSize(20, 300);
    vi.advanceTimersByTime(50);

    expect(fit).not.toHaveBeenCalled();
  });

  it("does not fit a terminal that is hidden meanwhile", () => {
    const entry = createEntry();
    setupResizeObserver(entry);
    changeSize(600, 300);
    disconnectResizeObserver(entry);
    entry.state = "detached";
    vi.advanceTimersByTime(50);

    expect(fit).not.toHaveBeenCalled();
  });

  it("gives a terminal the focus it asked for once it is shown", () => {
    const entry = createEntry();
    entry.pendingFocus = true;
    setupResizeObserver(entry);
    focusIfPending(entry);
    expect(entry.pendingFocus).toBe(true);

    changeSize(600, 300);
    vi.advanceTimersByTime(50);

    expect(document.activeElement).toBe(entry.terminal.textarea);
    expect(entry.pendingFocus).toBe(false);
  });
});
