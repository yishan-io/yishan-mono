import { daemonClient } from "@renderer/transport/daemon";
import type { TerminalStreamEvent } from "./terminalWireTypes";

/** The restored output of one session; `nextIndex` is where live output frames continue. */
export type TerminalOutputSnapshot = {
  nextIndex: number;
  output: string;
  exited: boolean;
};

const terminalFrameTextEncoder = new TextEncoder();
const terminalFrameTextDecoder = new TextDecoder();
// Frame format: [opcode] [sessionId + '\0'] [bytes]
const TERMINAL_INPUT_OPCODE = 0x01;
const TERMINAL_OUTPUT_OPCODE = 0x02;

let socketOpen = false;
let transportListenersRegistered = false;
const listenersBySessionId = new Map<string, Set<(event: TerminalStreamEvent) => void>>();

/** Counts the output frames seen per session, so live output is not applied twice after a restore. */
const nextIndexBySessionId = new Map<string, number>();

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

/** Stops a session and forgets its local subscriptions and frame index. */
export async function closeDaemonTerminalSession({ sessionId }: { sessionId: string }): Promise<void> {
  await daemonClient.call("terminal.stop", { sessionId });
  listenersBySessionId.delete(sessionId);
  nextIndexBySessionId.delete(sessionId);
}

/** Reads a session's buffered output and advances its frame index past it. */
export async function readTerminalOutput({
  sessionId,
  fromIndex = 0,
}: { sessionId: string; fromIndex?: number }): Promise<TerminalOutputSnapshot> {
  const { output, running } = await daemonClient.call("terminal.read", { sessionId });
  const currentIndex = Math.max(nextIndexBySessionId.get(sessionId) ?? 0, fromIndex);
  const nextIndex = currentIndex + (output ? 1 : 0);
  nextIndexBySessionId.set(sessionId, nextIndex);
  return { nextIndex, output, exited: !running };
}

/** Subscribes one listener to live output and the exit of one session; returns its teardown. */
export function subscribeTerminalOutput(
  { sessionId }: { sessionId: string },
  { onData }: { onData: (event: TerminalStreamEvent) => void },
): { unsubscribe: () => void } {
  ensureTransportListeners();
  const listeners = listenersBySessionId.get(sessionId) ?? new Set();
  listeners.add(onData);
  listenersBySessionId.set(sessionId, listeners);

  // `terminal.subscribe` starts the stream on the daemon. Output arrives as binary frames
  // (handleBinaryFrame); only the exit arrives as a notification, under its own method.
  const stopStream = daemonClient.subscribe("terminal.subscribe", { sessionId }, () => {});
  const stopExit = daemonClient.subscribe(
    "terminal.exit",
    undefined,
    (event) => {
      const payload = event.payload as { sessionId: string; exitCode?: number };
      // A session closed from here drops its listeners, so its exit is not reported.
      if (payload.sessionId === sessionId && listenersBySessionId.get(sessionId)?.has(onData)) {
        onData({ type: "exit", sessionId, exitCode: payload.exitCode });
      }
    },
    { registerWithDaemon: false },
  );

  return {
    unsubscribe: () => {
      stopStream();
      stopExit();
      listeners.delete(onData);
      if (listeners.size === 0 && listenersBySessionId.get(sessionId) === listeners) {
        listenersBySessionId.delete(sessionId);
      }

      if (!listenersBySessionId.has(sessionId)) {
        nextIndexBySessionId.delete(sessionId);
      }
      // fire-and-forget: the stream also ends with the connection.
      void daemonClient.call("terminal.unsubscribe", { sessionId, subscriptionId: 0 }).catch(() => undefined);
    },
  };
}

// ─── Binary frame codec ───────────────────────────────────────────────────────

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

  const listeners = listenersBySessionId.get(sessionId);
  if (!listeners) {
    return;
  }

  const nextIndex = (nextIndexBySessionId.get(sessionId) ?? 0) + 1;
  nextIndexBySessionId.set(sessionId, nextIndex);
  for (const listener of listeners) {
    listener({ type: "output", sessionId, chunk, nextIndex });
  }
}
