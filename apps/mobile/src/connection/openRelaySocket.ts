import { buildRelaySocketUrl } from "@/connection/relaySocketUrl";

/** Creates a WebSocket for a URL: React Native's in the app, a fake in tests. */
export type SocketFactory = (url: string) => WebSocket;

/** How long a socket may take to open before the attempt counts as failed. */
export const SOCKET_OPEN_TIMEOUT_MS = 15_000;

/**
 * Extra wait before an attempt, by the number of failed attempts before it. The
 * daemon client already waits 1 s between attempts; this spaces out attempts
 * while the phone has no network, so it does not wake up every second.
 */
export const RETRY_DELAYS_MS = [0, 1_000, 2_000, 5_000, 10_000] as const;

/** What `createRelaySocketOpener` needs. */
export type RelaySocketOpenerOptions = {
  relayBaseUrl: string;
  nodeId: string;
  /** A valid access token; called before every connect and reconnect, so it can refresh. */
  getAccessToken: () => Promise<string>;
  createSocket: SocketFactory;
  /** Called with each socket once it is open (the heartbeat starts here). */
  onSocketOpened?: (socket: WebSocket) => void;
  openTimeoutMs?: number;
};

/** The relay did not let the socket open. */
export class SocketOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SocketOpenError";
  }
}

/**
 * Builds the daemon client's `openSocket` for one node behind the relay. Each
 * call gets a fresh access token, opens the socket and resolves once it is open.
 */
export function createRelaySocketOpener(options: RelaySocketOpenerOptions): () => Promise<WebSocket> {
  let failedAttempts = 0;
  return async () => {
    const retryDelay = RETRY_DELAYS_MS[Math.min(failedAttempts, RETRY_DELAYS_MS.length - 1)] ?? 0;
    if (retryDelay > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelay));
    }
    try {
      const accessToken = await options.getAccessToken();
      const socket = options.createSocket(buildRelaySocketUrl(options.relayBaseUrl, options.nodeId, accessToken));
      await waitForOpen(socket, options.openTimeoutMs ?? SOCKET_OPEN_TIMEOUT_MS);
      failedAttempts = 0;
      options.onSocketOpened?.(socket);
      return socket;
    } catch (error) {
      failedAttempts += 1;
      throw error;
    }
  };
}

function waitForOpen(socket: WebSocket, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const settle = (error: Error | null) => {
      clearTimeout(timeout);
      socket.removeEventListener("open", handleOpen);
      socket.removeEventListener("error", handleFailure);
      socket.removeEventListener("close", handleFailure);
      if (error) {
        socket.close();
        reject(error);
      } else {
        resolve();
      }
    };
    const handleOpen = () => settle(null);
    const handleFailure = () => settle(new SocketOpenError("The relay connection could not be opened"));
    const timeout = setTimeout(() => settle(new SocketOpenError("Opening the relay connection timed out")), timeoutMs);
    socket.addEventListener("open", handleOpen);
    socket.addEventListener("error", handleFailure);
    socket.addEventListener("close", handleFailure);
  });
}
