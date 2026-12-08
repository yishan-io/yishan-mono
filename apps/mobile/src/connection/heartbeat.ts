import { getErrorMessage } from "@yishan-io/core";
import { RELAY_PING_FRAME, RELAY_PONG_FRAME } from "@yishan-io/core/relay";

/** How often an idle connection is checked. */
export const HEARTBEAT_INTERVAL_MS = 25_000;
/** How long the relay may take to answer a ping before the connection counts as dead. */
export const HEARTBEAT_TIMEOUT_MS = 10_000;

/** A running heartbeat on one socket. */
export type Heartbeat = {
  /** Checks the connection now (the app came back to the foreground). */
  probe(): void;
  stop(): void;
};

/**
 * Pings the relay on one open socket. A mobile network can drop a connection
 * without a close event; when a ping gets no pong in time, `onDead` runs once.
 * The heartbeat stops by itself when the socket closes.
 */
export function startHeartbeat(socket: WebSocket, onDead: () => void): Heartbeat {
  let pongTimeout: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const handleMessage = (event: MessageEvent) => {
    if (event.data === RELAY_PONG_FRAME && pongTimeout) {
      clearTimeout(pongTimeout);
      pongTimeout = null;
    }
  };
  const stop = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    clearInterval(interval);
    if (pongTimeout) {
      clearTimeout(pongTimeout);
    }
    socket.removeEventListener("message", handleMessage);
    socket.removeEventListener("close", stop);
  };
  const ping = () => {
    if (stopped || pongTimeout) {
      return;
    }
    try {
      socket.send(RELAY_PING_FRAME);
    } catch (error) {
      console.warn(`Sending the relay heartbeat failed: ${getErrorMessage(error)}`);
    }
    pongTimeout = setTimeout(() => {
      stop();
      onDead();
    }, HEARTBEAT_TIMEOUT_MS);
  };

  const interval = setInterval(ping, HEARTBEAT_INTERVAL_MS);
  socket.addEventListener("message", handleMessage);
  socket.addEventListener("close", stop);
  return { probe: ping, stop };
}
