import { createFixedRuntimeLayer } from "@renderer/ui/runtimeLayer/createFixedRuntimeLayer";
import type { FitAddon } from "@xterm/addon-fit";
import type { SearchAddon } from "@xterm/addon-search";
import { Terminal as Xterm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { createTerminalLinkHandler, loadTerminalAddons, startWebgl } from "./addons";
import { handleTerminalKey } from "./keyboard";
import "./screen.css";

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
  theme: {
    background: "#2b3038",
    foreground: "#e7ebf0",
  },
} as const;

const RESIZE_DEBOUNCE_MS = 50;

/** A pane that is still being laid out can be narrower; fitting to it would squeeze the shell. */
const MIN_HOST_WIDTH_PX = 48;
const MIN_HOST_HEIGHT_PX = 32;

const layer = createFixedRuntimeLayer("terminal-root-host");

/** xterm and the element it draws in, which is laid over a placeholder while the terminal is shown. */
export class TerminalScreen {
  readonly xterm: Xterm;
  readonly hostElement = document.createElement("div");
  readonly searchAddon: SearchAddon;
  private readonly fitAddon: FitAddon;
  /** Where the terminal is shown, if it is. */
  private placeholder: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | undefined;
  private stopWebgl: (() => void) | null = null;
  /** The terminal was asked to take focus and could not yet. */
  private isFocusPending = false;

  constructor(private readonly id: string) {
    this.hostElement.setAttribute("data-terminal-tab-id", id);
    Object.assign(this.hostElement.style, { position: "fixed", zIndex: "1" });
    this.park();
    // xterm has to be opened in an element that is in the document.
    layer.register(id, this.hostElement);

    this.xterm = new Xterm({ ...XTERM_OPTIONS, linkHandler: createTerminalLinkHandler() });
    this.xterm.open(this.hostElement);
    this.xterm.attachCustomKeyEventHandler((event) => handleTerminalKey(event, this.xterm));
    const { fitAddon, searchAddon } = loadTerminalAddons(this.xterm);
    this.fitAddon = fitAddon;
    this.searchAddon = searchAddon;
  }

  /** Shows the terminal over a placeholder. */
  show(placeholder: HTMLElement): void {
    const wasShown = this.placeholder !== null;
    this.placeholder = placeholder;
    this.hostElement.removeAttribute("aria-hidden");
    this.hostElement.removeAttribute("inert");
    layer.attach(this.id, placeholder);
    if (!wasShown) {
      this.observeSize();
      this.stopWebgl = startWebgl(this.xterm, () => this.fit());
    }
    this.fit();
    if (!wasShown) this.refresh();
    this.focusIfPending();
  }

  /** Hides the terminal, unless it is shown over another placeholder by now. */
  hide(placeholder: HTMLElement): void {
    if (this.placeholder !== placeholder) return;
    this.placeholder = null;
    this.stop();
    layer.detach(this.id, placeholder);
    this.park();
  }

  /** Focuses the terminal, as soon as it is shown. */
  focus(): void {
    this.isFocusPending = true;
    this.focusIfPending();
  }

  /** Fits to the host; returns whether the host has a usable size. Does nothing when it already fits. */
  fit(): boolean {
    if (!this.placeholder) return false;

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
    layer.refresh(this.id);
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
    this.placeholder = null;
    this.stop();
    this.xterm.dispose();
    layer.remove(this.id);
  }

  private stop(): void {
    clearTimeout(this.resizeTimer);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.stopWebgl?.();
    this.stopWebgl = null;
  }

  private park(): void {
    Object.assign(this.hostElement.style, {
      visibility: "hidden",
      left: "-10000px",
      top: "-10000px",
      width: "0",
      height: "0",
      pointerEvents: "none",
    });
    this.hostElement.setAttribute("aria-hidden", "true");
    this.hostElement.setAttribute("inert", "");
  }

  /** Fits whenever the size changes, and takes a pending focus once there is one. */
  private observeSize(): void {
    this.resizeObserver = new ResizeObserver(() => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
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
    if (!this.isFocusPending || !this.placeholder) return;
    this.xterm.focus();
    if (document.activeElement === this.xterm.textarea) this.isFocusPending = false;
  }
}
