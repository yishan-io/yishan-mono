import type { TerminalRuntimeEntry } from "./runtimeTypes";
import { resizeTerminal } from "./sessionStream";

const RESIZE_DEBOUNCE_MS = 50;

/** A pane that is still being laid out can be narrower; fitting to it would squeeze the shell. */
const MIN_HOST_WIDTH_PX = 48;
const MIN_HOST_HEIGHT_PX = 32;

export function parkTerminalHost(entry: TerminalRuntimeEntry): void {
  entry.hostElement.style.visibility = "hidden";
  entry.hostElement.style.left = "-10000px";
  entry.hostElement.style.top = "-10000px";
  entry.hostElement.style.width = "0";
  entry.hostElement.style.height = "0";
  entry.hostElement.style.pointerEvents = "none";
  entry.hostElement.setAttribute("aria-hidden", "true");
  // inert prevents all user interaction — must be removed on reattach.
  entry.hostElement.setAttribute("inert", "");
}

export function unparkTerminalHost(entry: TerminalRuntimeEntry): void {
  entry.hostElement.removeAttribute("aria-hidden");
  entry.hostElement.removeAttribute("inert");
  // visibility and pointer-events are restored by runtimeLayer.attach()
  // which sets them based on the placeholder rect.
}

/** Fits the terminal whenever its size changes, and focuses it once it has one. */
export function setupResizeObserver(entry: TerminalRuntimeEntry): void {
  disconnectResizeObserver(entry);

  let timerId: ReturnType<typeof setTimeout> | undefined;
  entry.resizeObserver = new ResizeObserver(() => {
    clearTimeout(timerId);
    timerId = setTimeout(() => {
      fitTerminal(entry);
      focusIfPending(entry);
    }, RESIZE_DEBOUNCE_MS);
  });
  entry.resizeObserver.observe(entry.hostElement);
}

export function disconnectResizeObserver(entry: TerminalRuntimeEntry): void {
  entry.resizeObserver?.disconnect();
  entry.resizeObserver = null;
}

/** Fits the terminal to its host; returns whether the host has a usable size. Does nothing when it already fits. */
export function fitTerminal(entry: TerminalRuntimeEntry): boolean {
  if (entry.state !== "attached") return false;

  const { width, height } = entry.hostElement.getBoundingClientRect();
  if (width < MIN_HOST_WIDTH_PX || height < MIN_HOST_HEIGHT_PX) return false;

  try {
    entry.fitAddon.fit();
    return true;
  } catch (error) {
    reportTerminalAsyncError("fit terminal", error);
    return false;
  }
}

export function refreshTerminalRenderer(entry: TerminalRuntimeEntry, action: string): void {
  const refresh = (entry.terminal as { refresh?: (start: number, end: number) => void }).refresh;
  if (typeof refresh !== "function") {
    return;
  }

  try {
    refresh.call(entry.terminal, 0, Math.max(0, entry.terminal.rows - 1));
  } catch (error) {
    reportTerminalAsyncError(action, error);
  }
}

/** Tells the shell the terminal's size; before the session is connected, connecting sends it. */
export function sendTerminalSize(entry: TerminalRuntimeEntry): void {
  if (!entry.sessionId) return;
  const { cols, rows } = entry.terminal;
  void resizeTerminal({ sessionId: entry.sessionId, cols, rows }).catch((error) =>
    reportTerminalAsyncError("resize terminal", error),
  );
}

/** Reports one terminal async error without breaking render lifecycle. */
export function reportTerminalAsyncError(action: string, error: unknown): void {
  console.error(`[TerminalRegistry] Failed to ${action}`, error);
}

/** Gives the terminal the focus it was asked to take; while it cannot (not shown yet), the request stays. */
export function focusIfPending(entry: TerminalRuntimeEntry): void {
  if (!entry.pendingFocus || entry.state !== "attached") return;
  entry.terminal.focus();
  if (document.activeElement === entry.terminal.textarea) entry.pendingFocus = false;
}

const XTERM_VIEWPORT_STYLE_ID = "yishan-xterm-viewport-style";
const XTERM_RIGHT_OVERSCAN_PX = 16;
const XTERM_BOTTOM_OVERSCAN_PX = 16;

export function ensureXtermViewportStyle(): void {
  if (document.getElementById(XTERM_VIEWPORT_STYLE_ID)) {
    return;
  }

  const style = document.createElement("style");
  style.id = XTERM_VIEWPORT_STYLE_ID;
  style.textContent = [
    "[data-terminal-tab-id] {",
    "  overflow: hidden !important;",
    "}",
    "[data-terminal-tab-id] .xterm-screen {",
    `  width: calc(100% + ${XTERM_RIGHT_OVERSCAN_PX}px) !important;`,
    `  height: calc(100% + ${XTERM_BOTTOM_OVERSCAN_PX}px) !important;`,
    "}",
    "[data-terminal-tab-id] .xterm-viewport {",
    "  overflow-y: scroll !important;",
    "  scrollbar-width: none !important;",
    "}",
    "[data-terminal-tab-id] .xterm-viewport::-webkit-scrollbar {",
    "  display: none !important;",
    "}",
  ].join("\n");
  document.head.appendChild(style);
}
