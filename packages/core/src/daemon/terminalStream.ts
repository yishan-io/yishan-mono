import type { DaemonClient } from "./client";

/** What one subscriber hears about its session, in order: the history once, then live output, then the exit. */
export type TerminalStreamHandlers = {
  /** The output before the stream; live output continues right after it. */
  onHistory: (history: Uint8Array) => void;
  onOutput: (chunk: Uint8Array) => void;
  onExit: () => void;
  /** The stream ended because it was not read fast enough; subscribing again brings the history. */
  onLagged: () => void;
};

export type TerminalSubscription = {
  /** Stops listening without telling the daemon, for a connection that is already gone. */
  stopListening: () => void;
  /** Resolves once nothing more of this stream can arrive. */
  unsubscribe: () => Promise<void>;
};

/** Terminal input, output and size over one daemon client. */
export type TerminalStreams = {
  /** Writes input to a session, as a binary frame while the socket is open and as an RPC otherwise. */
  writeTerminalInput: (input: { sessionId: string; data: string | Uint8Array }) => Promise<void>;
  /** Resizes a session's PTY. */
  resizeTerminal: (size: { sessionId: string; cols: number; rows: number }) => Promise<void>;
  /**
   * Subscribes to one session's output and exit. Rejects when the daemon does not know the session
   * (see `isSessionNotFoundError`).
   */
  subscribeTerminalOutput: (sessionId: string, handlers: TerminalStreamHandlers) => Promise<TerminalSubscription>;
};

type TerminalClient = Pick<
  DaemonClient,
  "call" | "sendBinary" | "subscribe" | "subscribeBinary" | "subscribeConnectionStatus"
>;

// Frame format: [opcode] [sessionId + '\0'] [bytes]
const TERMINAL_INPUT_OPCODE = 0x01;
const TERMINAL_OUTPUT_OPCODE = 0x02;
const SESSION_NOT_FOUND_RPC_CODE = -32004;

/** Whether the daemon does not know a session (any more). */
export function isSessionNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === SESSION_NOT_FOUND_RPC_CODE;
}

/** Terminal streams over a client; it starts listening to the client the first time a terminal needs it. */
export function createTerminalStreams(client: TerminalClient): TerminalStreams {
  const encoder = new TextEncoder();
  let socketOpen = false;
  let isListening = false;
  const listenersBySessionId = new Map<string, Set<(chunk: Uint8Array) => void>>();

  /** Decodes one incoming binary frame: [0x02] [sessionId + '\0'] [raw PTY bytes]. */
  const handleBinaryFrame = (buffer: ArrayBuffer) => {
    const data = new Uint8Array(buffer);
    if (data.length < 3 || data[0] !== TERMINAL_OUTPUT_OPCODE) return;
    const nullIdx = data.indexOf(0, 1);
    if (nullIdx < 0) return;
    const sessionId = decodeAscii(data.subarray(1, nullIdx));
    const chunk = data.subarray(nullIdx + 1);
    if (chunk.length === 0) return;
    for (const listener of listenersBySessionId.get(sessionId) ?? []) listener(chunk);
  };

  const listen = () => {
    if (isListening) return;
    isListening = true;
    client.subscribeConnectionStatus((status) => {
      socketOpen = status === "connected";
    });
    client.subscribeBinary(handleBinaryFrame);
  };

  /** Sends terminal input as a binary WebSocket frame: [0x01] [sessionId + '\0'] [input bytes]. */
  const sendInputFrame = (sessionId: string, data: string | Uint8Array) => {
    try {
      const sessionIdBytes = encoder.encode(sessionId);
      const inputBytes = typeof data === "string" ? encoder.encode(data) : data;
      const frame = new Uint8Array(1 + sessionIdBytes.length + 1 + inputBytes.length);
      frame[0] = TERMINAL_INPUT_OPCODE;
      frame.set(sessionIdBytes, 1);
      frame[1 + sessionIdBytes.length] = 0;
      frame.set(inputBytes, 1 + sessionIdBytes.length + 1);
      client.sendBinary(frame);
    } catch {
      // Best-effort: silently drop if the transport socket is in a bad state.
    }
  };

  return {
    async writeTerminalInput({ sessionId, data }) {
      listen();
      if (socketOpen) {
        sendInputFrame(sessionId, data);
        return;
      }
      // The socket is not open (a reconnect is in progress): the request waits for it.
      await client.call("terminal.send", {
        sessionId,
        input: typeof data === "string" ? data : new TextDecoder().decode(data),
      });
    },

    async resizeTerminal({ sessionId, cols, rows }) {
      // A hidden terminal measures 0×0; the PTY needs at least one cell.
      await client.call("terminal.resize", {
        sessionId,
        cols: Math.max(1, Math.floor(cols)),
        rows: Math.max(1, Math.floor(rows)),
      });
    },

    async subscribeTerminalOutput(sessionId, handlers) {
      listen();
      // Live output can arrive before the answer that carries the history; it waits here for it.
      let early: Uint8Array[] | null = [];
      const listener = (chunk: Uint8Array) => {
        if (early) early.push(chunk);
        else handlers.onOutput(chunk);
      };
      const listeners = listenersBySessionId.get(sessionId) ?? new Set();
      listeners.add(listener);
      listenersBySessionId.set(sessionId, listeners);
      const isSubscribed = () => listenersBySessionId.get(sessionId)?.has(listener) ?? false;

      const earlyEnds: Array<() => void> = [];
      const listenForEnd = (method: string, onEnd: () => void) =>
        client.subscribe(
          method,
          undefined,
          (event) => {
            if ((event.payload as { sessionId: string }).sessionId !== sessionId || !isSubscribed()) return;
            if (early) earlyEnds.push(onEnd);
            else onEnd();
          },
          { registerWithDaemon: false },
        );
      const stops = [
        listenForEnd("terminal.exit", handlers.onExit),
        listenForEnd("terminal.lagged", handlers.onLagged),
      ];
      const stopListening = () => {
        for (const stop of stops) stop();
        listeners.delete(listener);
        if (listeners.size === 0 && listenersBySessionId.get(sessionId) === listeners) {
          listenersBySessionId.delete(sessionId);
        }
      };

      try {
        const { history, running } = await client.call("terminal.subscribe", { sessionId });
        handlers.onHistory(decodeBase64(history));
        const waiting: Uint8Array[] = early;
        early = null;
        for (const chunk of waiting) handlers.onOutput(chunk);
        for (const onEnd of earlyEnds) onEnd();
        if (!running) handlers.onExit();
      } catch (error) {
        stopListening();
        throw error;
      }

      return {
        stopListening,
        unsubscribe: async () => {
          stopListening();
          // A failure means the connection is gone, and the stream with it.
          await client.call("terminal.unsubscribe", { sessionId, subscriptionId: 0 }).catch(() => undefined);
        },
      };
    },
  };
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

/** Session ids are ASCII; this avoids needing TextDecoder for them. */
function decodeAscii(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes);
}
