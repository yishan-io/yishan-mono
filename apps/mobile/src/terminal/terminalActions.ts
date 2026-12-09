import { Terminal } from "@/terminal/headlessTerminal";
import { getErrorMessage } from "@yishan-io/core";
import {
  type DaemonClient,
  type TerminalStreams,
  type TerminalSubscription,
  createTerminalStreams,
  isSessionNotFoundError,
} from "@yishan-io/core/daemon";

import { getDaemonClient, subscribeResync } from "@/connection/connectionActions";
import { type ScreenLine, readScreen } from "@/terminal/screenLines";

const SCROLLBACK = 1000;
/** Screen updates are published at most this often. */
const PUBLISH_INTERVAL_MS = 60;
/** Typing resends the size at most this often, so the size the desktop set comes back to the phone. */
const SIZE_RECLAIM_INTERVAL_MS = 1000;
const RESET = "\u001bc";

/** What a watched terminal reports. */
export type TerminalUpdate = { lines: ScreenLine[]; status: "connecting" | "running" | "exited"; error: string | null };

/** A watched terminal: type into it, size it to the phone, stop watching. */
export type TerminalWatch = {
  send: (data: string) => void;
  /** Sizes the screen and the PTY to the phone. */
  resize: (cols: number, rows: number) => void;
  dispose: () => void;
};

const streamsByClient = new WeakMap<DaemonClient, TerminalStreams>();

function getStreams(): TerminalStreams {
  const client = getDaemonClient();
  let streams = streamsByClient.get(client);
  if (!streams) {
    streams = createTerminalStreams(client);
    streamsByClient.set(client, streams);
  }
  return streams;
}

/**
 * Follows one daemon terminal: shows its history and live output in a
 * headless xterm, sends what the phone types, and subscribes again after a
 * dropped connection or when the phone fell behind.
 */
export function watchTerminal(sessionId: string, onUpdate: (update: TerminalUpdate) => void): TerminalWatch {
  const xterm = new Terminal({ cols: 80, rows: 24, scrollback: SCROLLBACK, allowProposedApi: true, convertEol: false });
  let subscription: TerminalSubscription | null = null;
  let status: TerminalUpdate["status"] = "connecting";
  let error: string | null = null;
  let disposed = false;
  let publishTimer: ReturnType<typeof setTimeout> | null = null;
  /** The history is being written, so what xterm answers to it is not input. */
  let isWritingHistory = false;
  let size: { cols: number; rows: number } | null = null;
  let sizeSentAt = 0;

  const publishNow = () => {
    publishTimer = null;
    if (disposed) return;
    onUpdate({ lines: readScreen(xterm.buffer.active, status === "running"), status, error });
  };
  const publish = () => {
    if (!publishTimer) publishTimer = setTimeout(publishNow, PUBLISH_INTERVAL_MS);
  };
  const write = (data: string | Uint8Array, done?: () => void) =>
    xterm.write(data, () => {
      done?.();
      publish();
    });

  const sendSize = () => {
    if (!size || status === "exited") return;
    sizeSentAt = Date.now();
    void getStreams()
      .resizeTerminal({ sessionId, ...size })
      .catch(() => undefined);
  };

  const input = (data: string) => {
    if (disposed || status !== "running") return;
    if (Date.now() - sizeSentAt >= SIZE_RECLAIM_INTERVAL_MS) sendSize();
    void getStreams()
      .writeTerminalInput({ sessionId, data })
      .catch((reason: unknown) => {
        error = getErrorMessage(reason);
        publish();
      });
  };
  // Programs ask the terminal questions (cursor position, colors); xterm answers them as input.
  xterm.onData((data) => {
    if (!(isWritingHistory && data.startsWith("\u001b"))) input(data);
  });

  const attach = async () => {
    const previous = subscription;
    subscription = null;
    await previous?.unsubscribe();
    if (disposed) return;
    try {
      const next = await getStreams().subscribeTerminalOutput(sessionId, {
        onHistory: (history) => {
          isWritingHistory = true;
          write(RESET);
          write(history, () => {
            isWritingHistory = false;
          });
        },
        onOutput: (chunk) => write(chunk),
        onExit: () => {
          status = "exited";
          publish();
        },
        onLagged: () => void attach(),
      });
      if (disposed) {
        void next.unsubscribe();
        return;
      }
      subscription = next;
      if (status === "connecting") status = "running";
      error = null;
      sendSize();
    } catch (reason) {
      if (isSessionNotFoundError(reason)) status = "exited";
      else error = getErrorMessage(reason);
    }
    publish();
  };

  const stopResync = subscribeResync(() => {
    subscription?.stopListening();
    subscription = null;
    void attach();
  });
  void attach();

  return {
    send: input,
    resize: (cols, rows) => {
      if (size?.cols !== cols || size?.rows !== rows) xterm.resize(cols, rows);
      size = { cols, rows };
      sendSize();
      publish();
    },
    dispose: () => {
      disposed = true;
      stopResync();
      if (publishTimer) clearTimeout(publishTimer);
      void subscription?.unsubscribe();
      subscription = null;
      xterm.dispose();
    },
  };
}
