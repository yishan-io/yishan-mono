import { getErrorMessage } from "../errors/getErrorMessage";
import type { DaemonMethods } from "./generated";
import { SocketSession, type SocketSessionEvents } from "./socketSession";
import { type DaemonNotification, buildRequest, parseJsonRpcMessage } from "./wire";

const RPC_REQUEST_TIMEOUT_MS = 30_000;

type PendingRequest = {
  method: string;
  socket: WebSocket;
  timeout: ReturnType<typeof setTimeout>;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

type ActiveSubscription = {
  method: string;
  params?: unknown;
  onNotification: (event: DaemonNotification) => void;
  /** True when the daemon must receive the method request to stream events. */
  registerWithDaemon: boolean;
};

/** The state of the client's connection to the daemon. */
export type ConnectionStatus = "connected" | "connecting" | "disconnected";

/**
 * How the client reaches the daemon. `openSocket` opens one socket and resolves
 * once it is open; the client calls it again to reconnect. Each platform
 * supplies its own (desktop: host discovery + browser WebSocket).
 */
export type RpcClientOptions = {
  openSocket: () => Promise<WebSocket>;
};

/** Arguments of `call`: params may be left out only for a method that takes none. */
type CallArguments<M extends keyof DaemonMethods> = undefined extends DaemonMethods[M]["params"]
  ? [params?: DaemonMethods[M]["params"], timeoutMs?: number]
  : [params: DaemonMethods[M]["params"], timeoutMs?: number];

/**
 * One daemon JSON-RPC transport client.
 *
 * Owns transport semantics only: request correlation/timeouts, generic
 * method subscriptions, raw binary frames, and connection-status listeners.
 * The socket object lifecycle lives in `SocketSession`; domain adapters own
 * their caches, payload validation, and frame codecs and never reach into
 * this client's internals.
 */
export class DaemonClient {
  private readonly socketSession: SocketSession;
  private readonly pendingRequestsById = new Map<string, PendingRequest>();
  private readonly subscriptionsById = new Map<string, ActiveSubscription>();
  private readonly binaryListeners = new Set<(frame: ArrayBuffer) => void>();
  private readonly connectionStatusListeners = new Set<(status: ConnectionStatus) => void>();
  private connectionStatus: ConnectionStatus = "connecting";
  private everConnected = false;
  private needsSubscriptionRestore = false;
  private disposed = false;

  constructor(options: RpcClientOptions) {
    const events: SocketSessionEvents = {
      onMessage: (data) => this.handleSocketMessage(data),
      onBinary: (frame) => this.handleBinaryFrame(frame),
      onDisconnected: (socket) => this.rejectPendingRequestsForSocket(socket, "daemon websocket closed"),
    };
    this.socketSession = new SocketSession({
      openSocket: options.openSocket,
      events,
      onConnectionStatus: (status) => this.emitConnectionStatus(status),
    });
  }

  /**
   * Calls one daemon method with an optional timeout override. Params and result
   * come from the Go types (see `apps/cli/tools/tsgen`); the daemon is our own
   * code, so its result is trusted and callers do not check it.
   */
  call<M extends keyof DaemonMethods>(method: M, ...args: CallArguments<M>): Promise<DaemonMethods[M]["result"]> {
    const [params, timeoutMs] = args;
    return this.request(method, params, timeoutMs) as Promise<DaemonMethods[M]["result"]>;
  }

  /**
   * Subscribes one listener to daemon notifications matching one method.
   * By default the method request is sent to the daemon to establish the
   * stream; pass `registerWithDaemon: false` for notifications the daemon
   * pushes unsolicited. Returns the removal function.
   */
  subscribe(
    method: string,
    params: unknown,
    onNotification: (event: DaemonNotification) => void,
    options?: { registerWithDaemon?: boolean },
  ): () => void {
    const registerWithDaemon = options?.registerWithDaemon ?? true;
    const subscriptionId = `sub-${Math.random().toString(36).slice(2)}`;
    this.subscriptionsById.set(subscriptionId, {
      method,
      params,
      onNotification,
      registerWithDaemon,
    });

    if (registerWithDaemon) {
      void this.sendSubscriptionRequest(method, params);
    }

    return () => {
      this.subscriptionsById.delete(subscriptionId);
    };
  }

  /** Sends one raw binary frame (the Terminal Domain owns the frame codec). */
  sendBinary(frame: Uint8Array): void {
    const socket = this.socketSession.getSocket();
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    try {
      socket.send(frame as unknown as Blob);
    } catch {
      // Best-effort: silently drop if socket is in a bad state.
    }
  }

  /** Subscribes one listener to raw incoming binary frames. Returns the removal function. */
  subscribeBinary(listener: (frame: ArrayBuffer) => void): () => void {
    this.binaryListeners.add(listener);
    return () => {
      this.binaryListeners.delete(listener);
    };
  }

  /** Subscribes one connection-status listener; the current status is emitted immediately. */
  subscribeConnectionStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.connectionStatusListeners.add(listener);
    listener(this.connectionStatus);
    return () => {
      this.connectionStatusListeners.delete(listener);
    };
  }

  /**
   * Whether the client has been connected at any time: a status other than
   * connected then means the connection was lost, rather than not made yet.
   */
  wasEverConnected(): boolean {
    return this.everConnected;
  }

  /**
   * Registers the daemon subscriptions again on the open socket. A relay keeps
   * the client's socket open while the daemon behind it restarts, so the new
   * daemon process has none of the old registrations: call this when the relay
   * reports the daemon back online.
   */
  restoreSubscriptions(): void {
    if (this.disposed || this.connectionStatus !== "connected") {
      return;
    }
    this.restoreDaemonSubscriptions();
  }

  /**
   * Drops the open socket at once and opens a new one, without waiting for a
   * close event that a dead network may never deliver (a missed heartbeat).
   */
  reconnect(): void {
    const socket = this.socketSession.getSocket();
    if (socket) {
      this.socketSession.invalidateSocket(socket);
    }
  }

  /** Stops all resources: pending requests, subscriptions, binary listeners, and the socket. */
  dispose(): void {
    this.disposed = true;
    for (const requestId of this.pendingRequestsById.keys()) {
      const pending = this.pendingRequestsById.get(requestId);
      if (!pending) {
        continue;
      }
      clearTimeout(pending.timeout);
      pending.reject(new Error(`daemon websocket client disposed while calling method "${pending.method}"`));
    }
    this.pendingRequestsById.clear();
    this.subscriptionsById.clear();
    this.binaryListeners.clear();
    this.connectionStatusListeners.clear();
    this.socketSession.dispose();
  }

  // ─── Internal wiring ────────────────────────────────────────────────────────

  /** Correlates one JSON-RPC request and resolves/rejects on response or timeout. */
  private async request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown> {
    const socket = await this.socketSession.ensureSocket();
    const request = buildRequest(method, params);
    const requestTimeoutMs = timeoutMs ?? RPC_REQUEST_TIMEOUT_MS;

    return await new Promise<unknown>((resolvePromise, rejectPromise) => {
      // A timeout fails this request only. One slow handler says nothing about
      // the socket: dropping it would fail every other call in flight on it.
      // A socket that is really dead ends through its close event, or through
      // reconnect() when a heartbeat is missed.
      const timeout = setTimeout(() => {
        if (!this.pendingRequestsById.has(request.id)) {
          return;
        }

        this.pendingRequestsById.delete(request.id);
        rejectPromise(new Error(`daemon RPC request timed out for method "${method}"`));
      }, requestTimeoutMs);

      this.pendingRequestsById.set(request.id, {
        method,
        socket,
        timeout,
        resolve: resolvePromise,
        reject: rejectPromise,
      });

      try {
        socket.send(JSON.stringify(request));
      } catch (error) {
        const pending = this.pendingRequestsById.get(request.id);
        if (pending) {
          clearTimeout(pending.timeout);
          this.pendingRequestsById.delete(request.id);
        }
        rejectPromise(new Error(getErrorMessage(error)));
        this.socketSession.invalidateSocket(socket);
      }
    });
  }

  private async sendSubscriptionRequest(method: string, params?: unknown): Promise<void> {
    try {
      await this.request(method, params);
    } catch {
      // A later reconnect attempt will re-register subscriptions again.
    }
  }

  private rejectPendingRequestsForSocket(socket: WebSocket, reason: string): void {
    for (const [requestId, pending] of this.pendingRequestsById.entries()) {
      if (pending.socket !== socket) {
        continue;
      }
      clearTimeout(pending.timeout);
      pending.reject(new Error(`${reason} while calling method "${pending.method}"`));
      this.pendingRequestsById.delete(requestId);
    }
  }

  private emitConnectionStatus(status: ConnectionStatus): void {
    this.connectionStatus = status;
    if (status === "connected") this.everConnected = true;
    for (const listener of this.connectionStatusListeners) {
      listener(status);
    }
    if (status === "disconnected") {
      this.needsSubscriptionRestore = true;
    } else if (status === "connected" && this.needsSubscriptionRestore && !this.disposed) {
      // Re-register daemon subscriptions only after a disconnect; the first
      // connect never races subscribe()'s own registration request.
      this.needsSubscriptionRestore = false;
      this.restoreDaemonSubscriptions();
    }
  }

  private restoreDaemonSubscriptions(): void {
    for (const subscription of this.subscriptionsById.values()) {
      if (!subscription.registerWithDaemon) {
        continue;
      }
      void this.sendSubscriptionRequest(subscription.method, subscription.params);
    }
  }

  private handleSocketMessage(data: unknown): void {
    let message: ReturnType<typeof parseJsonRpcMessage>;
    try {
      message = parseJsonRpcMessage(data);
    } catch {
      return;
    }

    if ("method" in message) {
      this.dispatchNotification({
        method: message.method,
        payload: message.params,
      });
      return;
    }

    const responseId = message.id;
    if (!responseId) {
      return;
    }

    const pending = this.pendingRequestsById.get(responseId);
    if (!pending) {
      return;
    }

    this.pendingRequestsById.delete(responseId);
    clearTimeout(pending.timeout);

    if (message.error) {
      const error = new Error(message.error.message || `daemon RPC error ${message.error.code}`) as Error & {
        code?: number;
        data?: unknown;
      };
      error.code = message.error.code;
      error.data = message.error.data;
      pending.reject(error);
      return;
    }

    pending.resolve(message.result);
  }

  private dispatchNotification(event: DaemonNotification): void {
    for (const subscription of this.subscriptionsById.values()) {
      if (subscription.method !== event.method) {
        continue;
      }
      subscription.onNotification(event);
    }
  }

  private handleBinaryFrame(frame: ArrayBuffer): void {
    for (const listener of this.binaryListeners) {
      listener(frame);
    }
  }
}
