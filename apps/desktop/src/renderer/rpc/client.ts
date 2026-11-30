import type { DaemonMethods } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { openDaemonSocket } from "./connection";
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

type ConnectionStatus = "connected" | "connecting" | "disconnected";

export type RpcClientOptions = {
  openSocket: () => Promise<WebSocket>;
};

/**
 * One daemon JSON-RPC transport client (desktop8 Phase 31).
 *
 * Owns transport semantics only: request correlation/timeouts, generic
 * method subscriptions, raw binary frames, and connection-status listeners.
 * The socket object lifecycle lives in `SocketSession`; domain adapters own
 * their caches, payload validation, and frame codecs and never reach into
 * this client's internals.
 */
export class DaemonRpcClient {
  private readonly socketSession: SocketSession;
  private readonly pendingRequestsById = new Map<string, PendingRequest>();
  private readonly subscriptionsById = new Map<string, ActiveSubscription>();
  private readonly binaryListeners = new Set<(frame: ArrayBuffer) => void>();
  private readonly connectionStatusListeners = new Set<(status: ConnectionStatus) => void>();
  private connectionStatus: ConnectionStatus = "connecting";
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

  /** Correlates one JSON-RPC request and resolves/rejects on response or timeout. */
  async request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown> {
    const socket = await this.socketSession.ensureSocket();
    const request = buildRequest(method, params);
    const requestTimeoutMs = timeoutMs ?? RPC_REQUEST_TIMEOUT_MS;

    return await new Promise<unknown>((resolvePromise, rejectPromise) => {
      const timeout = setTimeout(() => {
        if (!this.pendingRequestsById.has(request.id)) {
          return;
        }

        this.pendingRequestsById.delete(request.id);
        rejectPromise(new Error(`daemon RPC request timed out for method "${method}"`));
        this.socketSession.invalidateSocket(socket);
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
      };
      error.code = message.error.code;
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

// The client is constructed eagerly but opens its socket lazily on the first
// request/subscription, so module evaluation has no side effects.
const rpcClient = new DaemonRpcClient({
  openSocket: openDaemonSocket,
} satisfies RpcClientOptions);

/**
 * Resolves one JSON-RPC request with an optional timeout override. The daemon
 * is our own code, so its result is trusted to be `T`; callers do not check it.
 */
export function request<T = unknown>(method: string, params?: unknown, timeoutMs?: number): Promise<T> {
  return rpcClient.request(method, params, timeoutMs) as Promise<T>;
}

/** The shape of `request`, for daemon clients that take it as a dependency. */
export type DaemonRequest = typeof request;

/** Arguments of `call`: params may be left out only for a method that takes none. */
type CallArguments<M extends keyof DaemonMethods> = undefined extends DaemonMethods[M]["params"]
  ? [params?: DaemonMethods[M]["params"], timeoutMs?: number]
  : [params: DaemonMethods[M]["params"], timeoutMs?: number];

/**
 * Typed `request` for the methods in the generated `DaemonMethods` table (see
 * `apps/cli/tools/tsgen`): the params and the result come from the Go types.
 * Methods that are not in the table yet still go through `request`; a
 * namespace moves to `call` when its Go side moves to the method table.
 */
export function call<M extends keyof DaemonMethods>(
  method: M,
  ...args: CallArguments<M>
): Promise<DaemonMethods[M]["result"]> {
  const [params, timeoutMs] = args;
  return rpcClient.request(method, params, timeoutMs) as Promise<DaemonMethods[M]["result"]>;
}

/** The shape of `call`, for daemon clients that take it as a dependency. */
export type DaemonCall = typeof call;

/** Subscribes one listener to daemon notifications matching one method. */
export function subscribe(
  method: string,
  params: unknown,
  listener: (event: DaemonNotification) => void,
  options?: { registerWithDaemon?: boolean },
): () => void {
  return rpcClient.subscribe(method, params, listener, options);
}

/** Sends one raw binary frame (the Terminal Domain owns the frame codec). */
export function sendBinary(frame: Uint8Array): void {
  rpcClient.sendBinary(frame);
}

/** Subscribes one listener to raw incoming binary frames. */
export function subscribeBinary(listener: (frame: ArrayBuffer) => void): () => void {
  return rpcClient.subscribeBinary(listener);
}

/** Subscribes one connection-status listener; the current status is emitted immediately. */
export function subscribeConnectionStatus(
  listener: (status: "connected" | "connecting" | "disconnected") => void,
): () => void {
  return rpcClient.subscribeConnectionStatus(listener);
}

/** Stops all transport resources. */
export function dispose(): void {
  rpcClient.dispose();
}
