import { daemonClient } from "@renderer/transport/daemon";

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

const terminalFrameTextEncoder = new TextEncoder();
const terminalFrameTextDecoder = new TextDecoder();
// Frame format: [opcode] [sessionId + '\0'] [bytes]
const TERMINAL_INPUT_OPCODE = 0x01;
const TERMINAL_OUTPUT_OPCODE = 0x02;
const SESSION_NOT_FOUND_RPC_CODE = -32004;

let socketOpen = false;
let transportListenersRegistered = false;
const listenersBySessionId = new Map<string, Set<(chunk: Uint8Array) => void>>();

/**
 * Starts tracking the socket state and routing binary frames the first time the terminal needs them.
 * The root RPC delivers raw frames; this module owns the terminal frame codec.
 */
function ensureTransportListeners(): void {
  if (transportListenersRegistered) {
    return;
  }

  transportListenersRegistered = true;
  daemonClient.subscribeConnectionStatus((status) => {
    socketOpen = status === "connected";
  });

  daemonClient.subscribeBinary(handleBinaryFrame);
}

/** Writes input to a session, as a binary frame while the socket is open and as an RPC otherwise. */
export async function writeTerminalInput({
  sessionId,
  data,
}: { sessionId: string; data: string | Uint8Array }): Promise<void> {
  ensureTransportListeners();
  // Fast path: send as binary WebSocket frame — zero JSON overhead.
  if (socketOpen) {
    sendTerminalInputBinary(sessionId, data);
    return;
  }

  // Fallback: socket is not open yet (rare — e.g. reconnection in progress).
  await daemonClient.call("terminal.send", {
    sessionId,
    input: typeof data === "string" ? data : terminalFrameTextDecoder.decode(data),
  });
}

/** Resizes a session's PTY. */
export async function resizeTerminal({
  sessionId,
  cols,
  rows,
}: { sessionId: string; cols: number; rows: number }): Promise<void> {
  // A hidden terminal measures 0×0; the PTY needs at least one cell.
  await daemonClient.call("terminal.resize", {
    sessionId,
    cols: Math.max(1, Math.floor(cols)),
    rows: Math.max(1, Math.floor(rows)),
  });
}

/**
 * Subscribes to one session's output and exit. Rejects when the daemon does not know the session
 * (see `isSessionNotFoundError`).
 */
export async function subscribeTerminalOutput(
  sessionId: string,
  handlers: TerminalStreamHandlers,
): Promise<TerminalSubscription> {
  ensureTransportListeners();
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
    daemonClient.subscribe(
      method,
      undefined,
      (event) => {
        if ((event.payload as { sessionId: string }).sessionId !== sessionId || !isSubscribed()) return;
        if (early) earlyEnds.push(onEnd);
        else onEnd();
      },
      { registerWithDaemon: false },
    );
  const stops = [listenForEnd("terminal.exit", handlers.onExit), listenForEnd("terminal.lagged", handlers.onLagged)];
  const stopListening = () => {
    for (const stop of stops) stop();
    listeners.delete(listener);
    if (listeners.size === 0 && listenersBySessionId.get(sessionId) === listeners) {
      listenersBySessionId.delete(sessionId);
    }
  };

  try {
    const { history, running } = await daemonClient.call("terminal.subscribe", { sessionId });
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
      await daemonClient.call("terminal.unsubscribe", { sessionId, subscriptionId: 0 }).catch(() => undefined);
    },
  };
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

/** Whether the daemon does not know a session (any more). */
export function isSessionNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === SESSION_NOT_FOUND_RPC_CODE;
}

/** Sends terminal input as a binary WebSocket frame: [0x01] [sessionId + '\0'] [input bytes]. */
function sendTerminalInputBinary(sessionId: string, data: string | Uint8Array): void {
  try {
    const sessionIdBytes = terminalFrameTextEncoder.encode(sessionId);
    const inputBytes = typeof data === "string" ? terminalFrameTextEncoder.encode(data) : data;
    const frame = new Uint8Array(1 + sessionIdBytes.length + 1 + inputBytes.length);
    frame[0] = TERMINAL_INPUT_OPCODE;
    frame.set(sessionIdBytes, 1);
    frame[1 + sessionIdBytes.length] = 0;
    frame.set(inputBytes, 1 + sessionIdBytes.length + 1);
    daemonClient.sendBinary(frame);
  } catch {
    // Best-effort: silently drop if the transport socket is in a bad state.
  }
}

/** Decodes one incoming binary frame: [0x02] [sessionId + '\0'] [raw PTY bytes]. */
function handleBinaryFrame(buffer: ArrayBuffer): void {
  const data = new Uint8Array(buffer);
  if (data.length < 3 || data[0] !== TERMINAL_OUTPUT_OPCODE) {
    return; // Only terminal output is expected as binary.
  }

  const nullIdx = data.indexOf(0, 1);
  if (nullIdx < 0) {
    return;
  }

  const sessionId = terminalFrameTextDecoder.decode(data.subarray(1, nullIdx));
  const chunk = data.subarray(nullIdx + 1);
  if (chunk.length === 0) {
    return;
  }

  for (const listener of listenersBySessionId.get(sessionId) ?? []) {
    listener(chunk);
  }
}
