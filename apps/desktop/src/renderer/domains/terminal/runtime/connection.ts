import { getWorkspaces } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { stopSession } from "../mutations/terminalMutations";
import { type TerminalSession, terminalSessionStore } from "../state/terminalSessionStore";
import type { TerminalScreen } from "./screen";
import {
  type TerminalSubscription,
  isSessionNotFoundError,
  resizeTerminal,
  subscribeTerminalOutput,
  writeTerminalInput,
} from "./sessionStream";
import { type TerminalWriteQueue, createTerminalWriteQueue } from "./writeQueue";

const RESET = "\u001bc";
const HISTORY_WRITE_CHUNK_BYTES = 64 * 1024;

/** Typing resends the size at most this often, so a size another client set (the phone) comes back. */
const SIZE_RECLAIM_INTERVAL_MS = 1000;

/** Connects a screen to its daemon session: output, input and size. */
export class TerminalConnection {
  private readonly writeQueue: TerminalWriteQueue;
  private subscription: TerminalSubscription | null = null;
  private connecting: Promise<void> | null = null;
  private isResyncing = false;
  private isDisposed = false;
  /** Some output was written, so showing a history starts with a reset. */
  private hasShownOutput = false;
  /** The history is being written, so what xterm answers to it is not input. */
  private isWritingHistory = false;
  /** When the size was last sent; 0 before the first time. */
  private sizeSentAt = 0;

  constructor(
    private readonly id: string,
    private readonly screen: Pick<TerminalScreen, "xterm" | "fit">,
  ) {
    const { xterm } = screen;
    this.writeQueue = createTerminalWriteQueue(xterm, () => void this.resync());
    xterm.onData((data) => this.sendInput(data));
    xterm.onResize(() => this.sendSize());
    // The PTY takes the size of the side used last: focusing here takes it back from another client.
    xterm.textarea?.addEventListener("focus", () => this.sendSize());
    xterm.onTitleChange((title) => {
      if (title.trim()) this.updateSession({ title: title.trim() });
    });
  }

  /** Connects to the session, or starts one; the tab closes when that fails. */
  async connect(): Promise<void> {
    try {
      await this.attach();
    } catch (error) {
      console.error("[terminal] Failed to connect", error);
      if (this.isDisposed) return;
      showToast({ severity: "error", title: i18n.t("terminal.notice.createFailed"), message: getErrorMessage(error) });
      this.endSession();
    }
  }

  /** Connects again, after the connection to the daemon was lost. */
  reconnect(): void {
    if (!this.session) return;
    this.subscription?.stopListening();
    this.subscription = null;
    void this.connect();
  }

  /** Disconnects for good. */
  dispose(): void {
    this.isDisposed = true;
    void this.subscription?.unsubscribe();
    this.subscription = null;
  }

  private get session(): TerminalSession | undefined {
    return terminalSessionStore.getState().sessions[this.id];
  }

  private updateSession(patch: Partial<Omit<TerminalSession, "id">>): void {
    terminalSessionStore.getState().update(this.id, patch);
  }

  /** The shell is gone, and its tab with it. */
  private endSession(): void {
    terminalSessionStore.getState().remove(this.id);
  }

  private async attach(): Promise<void> {
    // An attach can still be waiting for the connection when a reconnect asks for another.
    if (this.connecting) return;
    this.connecting = this.attachOnce();
    try {
      await this.connecting;
    } finally {
      this.connecting = null;
    }
  }

  /** Shows the session's output so far, then what follows; starts a session that has not been started yet. */
  private async attachOnce(): Promise<void> {
    const knownId = this.session?.daemonSessionId;
    const subscription = knownId ? await this.subscribe(knownId, { isReplay: true }) : await this.startSession();
    if (!subscription) {
      // The daemon no longer knows the session: it ended, or the daemon restarted.
      if (knownId && !this.isDisposed) this.endSession();
      return;
    }

    if (this.isDisposed) {
      void subscription.unsubscribe();
      return;
    }
    this.subscription = subscription;
    this.sendSize();
  }

  /** Starts a session for the tab and runs its command; null when the tab is closed. */
  private async startSession(): Promise<TerminalSubscription | null> {
    const { session } = this;
    if (!session || this.isDisposed) return null;

    const { sessionId } = await daemonClient.call("terminal.start", {
      workspaceId: session.workspaceId,
      command: "",
      tabId: this.id,
      paneId: session.paneId?.trim() || `pane-${this.id}`,
    });
    if (this.isDisposed) {
      // The tab closed meanwhile; nothing else knows this session, so it ends here.
      await stopSession(sessionId).catch(() => undefined);
      return null;
    }

    const title = getInitialTitle(session);
    this.updateSession({ daemonSessionId: sessionId, ...(title ? { title } : {}) });
    const subscription = await this.subscribe(sessionId, { isReplay: false });
    if (!subscription) throw new Error("terminal session not found");
    const launchInput = toLaunchInput(session);
    if (launchInput) await writeTerminalInput({ sessionId, data: launchInput });
    return subscription;
  }

  /** Subscribes to one session; null when the daemon does not know it. */
  private async subscribe(
    sessionId: string,
    { isReplay }: { isReplay: boolean },
  ): Promise<TerminalSubscription | null> {
    const ifLive =
      <Args extends unknown[]>(handle: (...args: Args) => void) =>
      (...args: Args) => {
        if (!this.isDisposed) handle(...args);
      };
    try {
      return await subscribeTerminalOutput(sessionId, {
        onHistory: ifLive((history: Uint8Array) => this.writeHistory(history, isReplay)),
        onOutput: ifLive((chunk: Uint8Array) => this.writeQueue.write(chunk)),
        onExit: ifLive(() => this.endSession()),
        onLagged: ifLive(() => void this.resync()),
      });
    } catch (error) {
      if (isSessionNotFoundError(error)) return null;
      throw error;
    }
  }

  /**
   * Starts again from the history when output came faster than it could be shown. Slowing the program
   * down instead would stall it while the window is hidden.
   */
  private async resync(): Promise<void> {
    if (this.isResyncing || this.isDisposed) return;
    this.isResyncing = true;
    try {
      await this.connecting?.catch(() => undefined);
      const { subscription } = this;
      this.subscription = null;
      await subscription?.unsubscribe();
      if (!this.isDisposed) await this.attach();
    } catch (error) {
      // The connection is gone; reconnecting brings the history.
      console.error("[terminal] Failed to show the output again", error);
    } finally {
      this.isResyncing = false;
    }
  }

  private writeHistory(history: Uint8Array, isReplay: boolean): void {
    const { xterm } = this.screen;
    this.screen.fit();
    this.writeQueue.clear();
    // A reset that takes its turn, after what xterm is still writing.
    if (this.hasShownOutput) xterm.write(RESET);
    this.hasShownOutput = true;
    if (history.byteLength === 0) return;

    // Programs ask the terminal questions in their output. Those in a replay were answered long ago;
    // answering again would type the answers into the shell.
    this.isWritingHistory = isReplay;
    for (let offset = 0; offset < history.byteLength; offset += HISTORY_WRITE_CHUNK_BYTES) {
      xterm.write(history.subarray(offset, offset + HISTORY_WRITE_CHUNK_BYTES));
    }

    if (isReplay) {
      xterm.write("", () => {
        this.isWritingHistory = false;
      });
    }
  }

  private sendInput(data: string): void {
    const sessionId = this.session?.daemonSessionId;
    // While replaying, escape sequences are xterm's answers to old questions; keys still go through.
    if (!sessionId || (this.isWritingHistory && data.startsWith("\u001b"))) return;
    if (Date.now() - this.sizeSentAt >= SIZE_RECLAIM_INTERVAL_MS) this.sendSize();
    void writeTerminalInput({ sessionId, data }).catch((error) => {
      console.error("[terminal] Failed to send input", error);
    });
  }

  /** Tells the shell the screen's size; before there is a session, connecting sends it. */
  private sendSize(): void {
    const sessionId = this.session?.daemonSessionId;
    if (!sessionId) return;
    const { cols, rows } = this.screen.xterm;
    this.sizeSentAt = Date.now();
    void resizeTerminal({ sessionId, cols, rows }).catch((error) => {
      console.error("[terminal] Failed to resize", error);
    });
  }
}

/** What a new session is called until the shell sets a title. */
function getInitialTitle({ launchCommand, workspaceId }: TerminalSession): string | undefined {
  const worktreePath = getWorkspaces().find((workspace) => workspace.id === workspaceId)?.localPath;
  return launchCommand?.trim() || worktreePath?.split(/[\\/]/).filter(Boolean).at(-1);
}

/** Agent tabs end with their agent; other commands keep the shell. */
function toLaunchInput(session: TerminalSession): string | undefined {
  const command = session.launchCommand?.trim();
  if (!command) return undefined;
  return session.agentKind && !command.startsWith("exec ") ? `exec ${command}\r` : `${command}\r`;
}
