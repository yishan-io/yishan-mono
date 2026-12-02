import {
  type DaemonNotification,
  call,
  sendBinary,
  subscribeBinary,
  subscribeConnectionStatus,
  subscribe as subscribeTransport,
} from "@renderer/rpc";
import type { TerminalSessionLifecycleEvent, TerminalStreamEvent } from "./terminalWireTypes";

/** The payload of a `terminal.output` or `terminal.exit` notification. */
type TerminalStreamPayload = { sessionId?: string; chunk?: string | Uint8Array; exitCode?: number };

/** The restored output of one session; `nextIndex` is where live output frames continue. */
export type TerminalOutputSnapshot = {
  nextIndex: number;
  output: string;
  exited: boolean;
};

type TerminalSubscription = {
  method: string;
  /** The session a `terminal.subscribe` subscription follows. */
  sessionId?: string;
  onNotification: (event: DaemonNotification) => void;
};

const terminalFrameTextEncoder = new TextEncoder();
const terminalFrameTextDecoder = new TextDecoder();
// Frame format: [opcode] [sessionId + '\0'] [bytes]
const TERMINAL_INPUT_OPCODE = 0x01;
const TERMINAL_OUTPUT_OPCODE = 0x02;

let socketOpen = false;
let transportListenersRegistered = false;
const subscriptionsById = new Map<string, TerminalSubscription>();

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
  subscribeConnectionStatus((status) => {
    socketOpen = status === "connected";
  });

  subscribeBinary(handleBinaryFrame);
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
  await call("terminal.send", {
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
  await call("terminal.resize", {
    sessionId,
    cols: Math.max(1, Math.floor(cols)),
    rows: Math.max(1, Math.floor(rows)),
  });
}

/** Stops a session and forgets its local subscriptions and frame index. */
export async function closeDaemonTerminalSession({ sessionId }: { sessionId: string }): Promise<void> {
  await call("terminal.stop", { sessionId });
  dropSubscriptionsForSession(sessionId);
  nextIndexBySessionId.delete(sessionId);
}

/** Reads a session's buffered output and advances its frame index past it. */
export async function readTerminalOutput({
  sessionId,
  fromIndex = 0,
}: { sessionId: string; fromIndex?: number }): Promise<TerminalOutputSnapshot> {
  const { output, running } = await call("terminal.read", { sessionId });
  const currentIndex = Math.max(nextIndexBySessionId.get(sessionId) ?? 0, fromIndex);
  const nextIndex = currentIndex + (output ? 1 : 0);
  nextIndexBySessionId.set(sessionId, nextIndex);
  return { nextIndex, output, exited: !running };
}

/** Subscribes one listener to live output/exit frames for one session. */
export function subscribeTerminalOutput(
  input: { sessionId: string },
  handlers: { onData: (event: TerminalStreamEvent) => void; onError?: (error: unknown) => void },
): Promise<{ unsubscribe: () => void }> {
  ensureTransportListeners();
  const { sessionId } = input;
  const unsubscribeTerminal = subscribeTerminal({
    method: "terminal.subscribe",
    params: { sessionId },
    sessionId,
    registerWithDaemon: true,
    onNotification: (event) => {
      const payload = event.payload as TerminalStreamPayload;
      if (event.method === "terminal.output") {
        const eventSessionId = payload.sessionId || sessionId;
        const chunk = payload.chunk ?? "";
        const nextIndex = (nextIndexBySessionId.get(eventSessionId) ?? 0) + 1;
        nextIndexBySessionId.set(eventSessionId, nextIndex);
        handlers.onData({ type: "output", sessionId: eventSessionId, chunk, nextIndex });
        return;
      }
      if (event.method === "terminal.exit") {
        handlers.onData({ type: "exit", sessionId: payload.sessionId || sessionId, exitCode: payload.exitCode });
        return;
      }
      handlers.onData(event as unknown as TerminalStreamEvent);
    },
  });
  return Promise.resolve({
    unsubscribe: () => {
      unsubscribeTerminal();
      teardownTerminalSubscription(sessionId);
    },
  });
}

/** Subscribes one listener to global terminal session lifecycle updates. */
export function subscribeTerminalSessions(handlers: {
  onData: (event: TerminalSessionLifecycleEvent) => void;
  onError?: (error: unknown) => void;
}): Promise<{ unsubscribe: () => void }> {
  const unsubscribeTerminal = subscribeTerminal({
    method: "terminal.sessions",
    params: undefined,
    registerWithDaemon: false,
    onNotification: (event) => handlers.onData(event as unknown as TerminalSessionLifecycleEvent),
  });
  return Promise.resolve({ unsubscribe: unsubscribeTerminal });
}

/** Registers one terminal subscription locally and with the transport. */
function subscribeTerminal(options: {
  method: string;
  params?: unknown;
  sessionId?: string;
  onNotification: (event: DaemonNotification) => void;
  registerWithDaemon: boolean;
}): () => void {
  const subscriptionId = `terminal-sub-${Math.random().toString(36).slice(2)}`;
  subscriptionsById.set(subscriptionId, {
    method: options.method,
    sessionId: options.sessionId,
    onNotification: options.onNotification,
  });
  const dispatch = (event: DaemonNotification) => {
    subscriptionsById.get(subscriptionId)?.onNotification(event);
  };
  const unsubscribeTransport = subscribeTransport(options.method, options.params, dispatch, {
    registerWithDaemon: options.registerWithDaemon,
  });

  // The daemon pushes terminal.exit notifications on the same subscription
  // stream as terminal.subscribe, but the transport dispatches notifications
  // by exact method match. Register a shadow terminal.exit transport
  // subscription so exit events reach the same handler.
  const unsubscribeExitTransport =
    options.method === "terminal.subscribe"
      ? subscribeTransport("terminal.exit", options.params, dispatch, { registerWithDaemon: false })
      : undefined;
  return () => {
    subscriptionsById.delete(subscriptionId);
    unsubscribeTransport();
    unsubscribeExitTransport?.();
  };
}

/** Tears down terminal state for one session: frame index and daemon side. */
function teardownTerminalSubscription(sessionId: string): void {
  const hasRemainingSubscription = [...subscriptionsById.values()].some(
    (candidate) => candidate.method === "terminal.subscribe" && candidate.sessionId === sessionId,
  );
  if (!hasRemainingSubscription) {
    nextIndexBySessionId.delete(sessionId);
  }
  void call("terminal.unsubscribe", { sessionId, subscriptionId: 0 }).catch(() => undefined);
}

function dropSubscriptionsForSession(sessionId: string): void {
  for (const [subscriptionId, subscription] of subscriptionsById.entries()) {
    if (subscription.method === "terminal.subscribe" && subscription.sessionId === sessionId) {
      subscriptionsById.delete(subscriptionId);
    }
  }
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
    sendBinary(frame);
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

  // Dispatch as a terminal output event to matching terminal.subscribe subscriptions.
  for (const subscription of subscriptionsById.values()) {
    if (subscription.method !== "terminal.subscribe") {
      continue;
    }
    if (subscription.sessionId && subscription.sessionId !== sessionId) {
      continue;
    }
    subscription.onNotification({ method: "terminal.output", payload: { type: "output", sessionId, chunk } });
  }
}
