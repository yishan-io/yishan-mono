import type { FitAddon } from "@xterm/addon-fit";
import type { SearchAddon } from "@xterm/addon-search";
import { Terminal as Xterm } from "@xterm/xterm";
import { SEMANTIC_COLOR_TOKENS } from "@yishan-io/design-tokens";
import "@xterm/xterm/css/xterm.css";
import { createTerminalLinkHandler, loadTerminalAddons, startWebgl } from "./addons";
import { handleTerminalKey } from "./keyboard";
import "./screen.css";

/** The terminal stays dark in both app themes, on the dark editor surface. */
export const TERMINAL_COLORS = {
  background: SEMANTIC_COLOR_TOKENS.dark.background.editor,
  foreground: SEMANTIC_COLOR_TOKENS.dark.text.primary,
} as const;

const XTERM_OPTIONS = {
  cursorBlink: true,
  convertEol: true,
  allowProposedApi: true,
  fontFamily: '"MesloLGS NF", "JetBrains Mono", "SF Mono", Menlo, monospace',
  fontSize: 13,
  lineHeight: 1.4,
  scrollback: 2_000,
  smoothScrollDuration: 0,
  scrollSensitivity: 1,
  fastScrollSensitivity: 5,
  rescaleOverlappingGlyphs: true,
  theme: TERMINAL_COLORS,
} as const;

const RESIZE_DEBOUNCE_MS = 50;

/** Starting WebGL again costs a moment, so a terminal that is hidden shortly keeps it. */
const WEBGL_RELEASE_DELAY_MS = 10_000;

/** A pane that is still being laid out can be narrower; fitting to it would squeeze the shell. */
const MIN_HOST_WIDTH_PX = 48;
const MIN_HOST_HEIGHT_PX = 32;

/** xterm and the element it draws in, which moves into a view while the terminal is shown and outlives it. */
export class TerminalScreen {
  readonly xterm: Xterm;
  private readonly hostElement = document.createElement("div");
  readonly searchAddon: SearchAddon;
  private readonly fitAddon: FitAddon;
  /** The view's element the terminal is shown in, if it is. */
  private container: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | undefined;
  private stopWebgl: (() => void) | null = null;
  private webglReleaseTimer: ReturnType<typeof setTimeout> | undefined;
  /** The terminal was asked to take focus and could not yet. */
  private isFocusPending = false;

  /** xterm can only be opened in the document, so it needs the first view's element. */
  constructor(container: HTMLElement) {
    this.hostElement.className = "terminal-host";
    container.append(this.hostElement);

    this.xterm = new Xterm({ ...XTERM_OPTIONS, linkHandler: createTerminalLinkHandler() });
    this.xterm.open(this.hostElement);
    this.xterm.attachCustomKeyEventHandler((event) => handleTerminalKey(event, this.xterm));
    const { fitAddon, searchAddon } = loadTerminalAddons(this.xterm);
    this.fitAddon = fitAddon;
    this.searchAddon = searchAddon;
  }

  /** Shows the terminal in a view's element. */
  show(container: HTMLElement): void {
    this.container = container;
    container.append(this.hostElement);
    if (!this.resizeObserver) this.observeSize();
    this.updateWebgl();
    this.fit();
    this.refresh();
    this.focusIfPending();
  }

  /**
   * Takes the terminal out of a view's element, unless another one has it by now. A terminal that has
   * focus takes it back when it is shown again, as when React mounts its view a second time.
   */
  hide(container: HTMLElement): void {
    if (this.container !== container) return;
    if (document.activeElement === this.xterm.textarea) this.isFocusPending = true;
    this.container = null;
    this.stopObserving();
    this.hostElement.remove();
    this.updateWebgl();
  }

  /** Focuses the terminal, as soon as it is shown. */
  focus(): void {
    this.isFocusPending = true;
    this.focusIfPending();
  }

  /** Fits to the host; returns whether the host has a usable size. Does nothing when it already fits. */
  fit(): boolean {
    if (!this.container) return false;

    const { width, height } = this.hostElement.getBoundingClientRect();
    if (width < MIN_HOST_WIDTH_PX || height < MIN_HOST_HEIGHT_PX) return false;

    try {
      this.fitAddon.fit();
      return true;
    } catch (error) {
      console.error("[terminal] Failed to fit", error);
      return false;
    }
  }

  /** Lays out and draws the terminal again after the window was in the background or the computer slept. */
  recover(): void {
    if (!this.fit()) return;

    try {
      // xterm's texture atlas can be corrupt after sleep.
      this.xterm.clearTextureAtlas();
    } catch (error) {
      console.error("[terminal] Failed to clear the texture atlas", error);
    }

    this.refresh();
  }

  /** Destroys xterm and removes its element. */
  dispose(): void {
    this.container = null;
    this.stopObserving();
    this.releaseWebgl();
    this.xterm.dispose();
    this.hostElement.remove();
  }

  private stopObserving(): void {
    clearTimeout(this.resizeTimer);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  /** Uses WebGL while the terminal is visible; one in a hidden workspace is in its view, but has no size. */
  private updateWebgl(): void {
    clearTimeout(this.webglReleaseTimer);
    const { width, height } = this.hostElement.getBoundingClientRect();
    if (this.container && width > 0 && height > 0) {
      this.stopWebgl ??= startWebgl(this.xterm, () => this.fit());
    } else if (this.stopWebgl) {
      this.webglReleaseTimer = setTimeout(() => this.releaseWebgl(), WEBGL_RELEASE_DELAY_MS);
    }
  }

  private releaseWebgl(): void {
    clearTimeout(this.webglReleaseTimer);
    this.stopWebgl?.();
    this.stopWebgl = null;
  }

  /** Follows the size, which is none while the terminal is hidden, and takes a pending focus once there is one. */
  private observeSize(): void {
    this.resizeObserver = new ResizeObserver(() => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        this.updateWebgl();
        this.fit();
        this.focusIfPending();
      }, RESIZE_DEBOUNCE_MS);
    });
    this.resizeObserver.observe(this.hostElement);
  }

  private refresh(): void {
    this.xterm.refresh(0, this.xterm.rows - 1);
  }

  private focusIfPending(): void {
    if (!this.isFocusPending || !this.container) return;
    this.xterm.focus();
    if (document.activeElement === this.xterm.textarea) this.isFocusPending = false;
  }
}
