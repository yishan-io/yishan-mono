import { type ConnectionStatus, DaemonClient } from "@yishan-io/core/daemon";
import { RELAY_METHOD_NODE_STATUS, type RelayNodeStatus, parseRelayNodeStatus } from "@yishan-io/core/relay";

import { SessionExpiredError } from "@/auth/errors";
import { type ConnectionState, deriveConnectionState } from "@/connection/connectionState";
import { type Heartbeat, startHeartbeat } from "@/connection/heartbeat";
import { type SocketFactory, createRelaySocketOpener } from "@/connection/openRelaySocket";

/** What a `NodeConnection` needs. */
export type NodeConnectionOptions = {
  relayBaseUrl: string;
  nodeId: string;
  /** A valid access token; throws SessionExpiredError when the user must sign in again. */
  getAccessToken: () => Promise<string>;
  createSocket: SocketFactory;
  onStateChange: (state: ConnectionState) => void;
  /** The daemon is reachable again after a drop: data shown on screen may have missed events. */
  onResynced: () => void;
};

/**
 * The phone's connection to one computer's daemon through the relay. It
 * reconnects by itself (the daemon client retries; each attempt gets a fresh
 * token), follows `relay.nodeStatus`, and stops for good when the sign-in expires.
 */
export class NodeConnection {
  /** The daemon client; calls wait for the connection. */
  readonly client: DaemonClient;
  private socketStatus: ConnectionStatus = "connecting";
  private nodeStatus: RelayNodeStatus | null = null;
  private sessionExpired = false;
  private state: ConnectionState = "connecting";
  private everConnected = false;
  private heartbeat: Heartbeat | null = null;

  constructor(private readonly options: NodeConnectionOptions) {
    const openSocket = createRelaySocketOpener({
      relayBaseUrl: options.relayBaseUrl,
      nodeId: options.nodeId,
      getAccessToken: () => this.getAccessToken(),
      createSocket: options.createSocket,
      onSocketOpened: (socket) => this.startHeartbeat(socket),
    });
    this.client = new DaemonClient({ openSocket });
    this.client.subscribe(
      RELAY_METHOD_NODE_STATUS,
      undefined,
      (notification) => this.handleNodeStatus(notification.payload),
      {
        registerWithDaemon: false,
      },
    );
    this.client.subscribeConnectionStatus((status) => this.handleSocketStatus(status));
  }

  /** Opens the connection now instead of on the first call. */
  start(): void {
    this.client.call("daemon.ping").catch(() => {
      // The state reports the outcome; a failed first ping only means the connection is not there yet.
    });
  }

  /** The current connection state. */
  getState(): ConnectionState {
    return this.state;
  }

  /** Checks a connection that may have died while the app was in the background. */
  probe(): void {
    this.heartbeat?.probe();
  }

  /** Closes the connection and stops reconnecting. */
  dispose(): void {
    this.heartbeat?.stop();
    this.heartbeat = null;
    this.client.dispose();
  }

  private async getAccessToken(): Promise<string> {
    try {
      return await this.options.getAccessToken();
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        this.sessionExpired = true;
        this.dispose();
        this.updateState();
      }
      throw error;
    }
  }

  private startHeartbeat(socket: WebSocket): void {
    this.heartbeat?.stop();
    this.heartbeat = startHeartbeat(socket, () => this.client.reconnect());
  }

  private handleSocketStatus(status: ConnectionStatus): void {
    this.socketStatus = status;
    if (status !== "connected") {
      // A new socket gets its own first relay.nodeStatus.
      this.nodeStatus = null;
    }
    this.updateState();
  }

  private handleNodeStatus(params: unknown): void {
    const nodeStatus = parseRelayNodeStatus(params);
    if (!nodeStatus) {
      return;
    }
    const previous = this.nodeStatus;
    this.nodeStatus = nodeStatus.status;
    if (previous === "offline" && nodeStatus.status === "online") {
      // The daemon reconnected behind the open socket: it is a new process (or a new
      // relay connection) without this client's subscriptions.
      this.client.restoreSubscriptions();
    }
    this.updateState();
  }

  private updateState(): void {
    const next = deriveConnectionState({
      socketStatus: this.socketStatus,
      nodeStatus: this.nodeStatus,
      sessionExpired: this.sessionExpired,
    });
    if (next === this.state) {
      return;
    }
    this.state = next;
    this.options.onStateChange(next);
    if (next === "connected") {
      if (this.everConnected) {
        this.options.onResynced();
      }
      this.everConnected = true;
    }
  }
}
