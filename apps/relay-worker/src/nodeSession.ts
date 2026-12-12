import { DurableObject } from "cloudflare:workers";
import type { RelayEnv } from "./env";
import {
  EVENT_ACK_PREFIX,
  type EventAckStatus,
  type HookEvent,
  decodeEventAck,
  encodeEventFrame,
} from "./eventProtocol";
import {
  CLOSE_REPLACED,
  CODE_FRAME_TOO_LARGE,
  CODE_NODE_OFFLINE,
  MAX_CLIENT_FRAME_BYTES,
  PING_FRAME,
  PONG_FRAME,
  decodeClientBinary,
  decodeEnvelope,
  encodeClientBinary,
  encodeEnvelope,
  exceedsUtf8Bytes,
  nodeStatusFrame,
  relayErrorFrame,
  requestIdOf,
} from "./protocol";
import { userNodesStub } from "./stubs";

const DAEMON_TAG = "daemon";
const CLIENT_TAG_PREFIX = "client:";
const CLIENT_ID_PREFIX = "c_";
const EVENT_ID_PREFIX = "ev_";
const RANDOM_ID_BYTES = 8;
const CLOSE_NORMAL = 1000;

/** Request headers the Worker sets when it hands a connection to a NodeSession. */
export const SESSION_HEADERS = {
  userId: "X-Relay-User-Id",
  nodeId: "X-Relay-Node-Id",
  daemonVersion: "X-Relay-Daemon-Version",
} as const;

/** Paths of the NodeSession fetch handler. */
export const SESSION_PATHS = { daemon: "/daemon", client: "/client" } as const;

/**
 * Outcome of handing a webhook event to the daemon: its ack, or why none
 * came (no daemon connected, or no ack in time).
 */
export type EventDelivery = { status: EventAckStatus | "offline" | "timeout"; reason?: string };

/**
 * What a hibernated socket remembers. A replaced daemon socket is marked so
 * its late close event does not take the node offline.
 */
type SocketAttachment =
  | { role: "daemon"; userId: string; nodeId: string }
  | { role: "client"; clientId: string }
  | { role: "replaced" };

/**
 * One daemon connection and its clients for one (user, node). Every client
 * frame goes to the daemon in an envelope with the client's id; every daemon
 * envelope goes to exactly one client. Nothing that must survive a restart is
 * kept in memory: the sockets and their attachments are the whole state.
 */
export class NodeSession extends DurableObject<RelayEnv> {
  /**
   * Events waiting for their ack, by event id. In memory on purpose: a
   * pending deliverEvent call keeps the object awake, and nothing is stored.
   */
  private readonly pendingEvents = new Map<string, (delivery: EventDelivery) => void>();

  /** Daemons already written to the UserNodes index whose socket is not accepted yet. */
  private connectingDaemons = 0;

  constructor(ctx: DurableObjectState, env: RelayEnv) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_FRAME, PONG_FRAME));
  }

  /** Accepts a daemon or client WebSocket that the Worker has already authenticated. */
  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === SESSION_PATHS.daemon) {
      return this.acceptDaemon(request);
    }
    if (path === SESSION_PATHS.client) {
      return this.acceptClient();
    }
    return new Response("not found", { status: 404 });
  }

  /** Whether a daemon is connected right now, or is just being accepted (so it is not forgotten in between). */
  async isDaemonConnected(): Promise<boolean> {
    return this.connectingDaemons > 0 || this.currentDaemon() !== null;
  }

  /**
   * Hands one verified webhook event to the daemon and waits for its ack.
   * Resolves "offline" without a daemon (or when it drops while waiting) and
   * "timeout" when no ack arrives within timeoutMs.
   */
  async deliverEvent(event: HookEvent, timeoutMs: number): Promise<EventDelivery> {
    const daemon = this.currentDaemon();
    if (!daemon) {
      return { status: "offline" };
    }
    const id = newRandomId(EVENT_ID_PREFIX);
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.settleEvent(id, { status: "timeout" }), timeoutMs);
      this.pendingEvents.set(id, (delivery) => {
        clearTimeout(timer);
        resolve(delivery);
      });
      try {
        daemon.send(encodeEventFrame({ id, event }));
      } catch {
        this.settleEvent(id, { status: "offline" });
      }
    });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const attachment = attachmentOf(ws);
    if (attachment?.role === "daemon") {
      this.forwardFromDaemon(message);
    } else if (attachment?.role === "client") {
      this.forwardFromClient(ws, attachment.clientId, message);
    }
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    // Finish the close handshake; without this the peer never sees its socket close.
    ws.close(isSendableCloseCode(code) ? code : CLOSE_NORMAL, "closed");
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  private async acceptDaemon(request: Request): Promise<Response> {
    const userId = request.headers.get(SESSION_HEADERS.userId) ?? "";
    const nodeId = request.headers.get(SESSION_HEADERS.nodeId) ?? "";
    const daemonVersion = request.headers.get(SESSION_HEADERS.daemonVersion) ?? "";
    // First, so a failed index write refuses the connection instead of leaving it half set up.
    this.connectingDaemons += 1;
    try {
      await userNodesStub(this.env, userId).nodeConnected(nodeId, daemonVersion);
    } finally {
      this.connectingDaemons -= 1;
    }
    for (const previous of this.ctx.getWebSockets(DAEMON_TAG)) {
      previous.serializeAttachment({ role: "replaced" } satisfies SocketAttachment);
      previous.close(CLOSE_REPLACED, "replaced by a newer connection of this node");
    }
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, [DAEMON_TAG]);
    server.serializeAttachment({ role: "daemon", userId, nodeId } satisfies SocketAttachment);
    for (const { socket, clientId } of this.clients()) {
      server.send(encodeEnvelope({ kind: "open", clientId }));
      socket.send(nodeStatusFrame("online", clientId));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  private acceptClient(): Response {
    const clientId = newRandomId(CLIENT_ID_PREFIX);
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, [CLIENT_TAG_PREFIX + clientId]);
    server.serializeAttachment({ role: "client", clientId } satisfies SocketAttachment);
    const daemon = this.currentDaemon();
    daemon?.send(encodeEnvelope({ kind: "open", clientId }));
    server.send(nodeStatusFrame(daemon ? "online" : "offline", clientId));
    return new Response(null, { status: 101, webSocket: client });
  }

  private forwardFromClient(ws: WebSocket, clientId: string, message: string | ArrayBuffer): void {
    if (typeof message !== "string") {
      // Binary frames are terminal traffic; without a daemon there is nobody to answer.
      if (message.byteLength <= MAX_CLIENT_FRAME_BYTES) {
        this.currentDaemon()?.send(encodeClientBinary(clientId, new Uint8Array(message)));
      }
      return;
    }
    if (exceedsUtf8Bytes(message, MAX_CLIENT_FRAME_BYTES)) {
      replyWithError(ws, message, CODE_FRAME_TOO_LARGE, "frame is larger than the relay accepts");
      return;
    }
    const daemon = this.currentDaemon();
    if (!daemon) {
      replyWithError(ws, message, CODE_NODE_OFFLINE, "node is offline");
      return;
    }
    daemon.send(encodeEnvelope({ kind: "msg", clientId, payload: message }));
  }

  private forwardFromDaemon(message: string | ArrayBuffer): void {
    if (typeof message !== "string") {
      const decoded = decodeClientBinary(new Uint8Array(message));
      if (!decoded.ok) {
        console.warn("relay: dropped invalid binary frame from daemon:", decoded.error);
        return;
      }
      this.clientSocket(decoded.value.clientId)?.send(decoded.value.frame);
      return;
    }
    if (message.startsWith(EVENT_ACK_PREFIX)) {
      this.acceptEventAck(message);
      return;
    }
    const decoded = decodeEnvelope(message);
    if (!decoded.ok) {
      console.warn("relay: dropped invalid envelope from daemon:", decoded.error);
      return;
    }
    const envelope = decoded.value;
    if (envelope.kind === "msg") {
      this.clientSocket(envelope.clientId)?.send(envelope.payload);
    } else if (envelope.kind === "close") {
      this.clientSocket(envelope.clientId)?.close(CLOSE_NORMAL, "closed by node");
    }
  }

  private acceptEventAck(message: string): void {
    const decoded = decodeEventAck(message);
    if (!decoded.ok) {
      console.warn("relay: dropped invalid event ack from daemon:", decoded.error);
      return;
    }
    const { id, status, reason } = decoded.value;
    this.settleEvent(id, reason ? { status, reason } : { status });
  }

  private settleEvent(id: string, delivery: EventDelivery): void {
    const resolve = this.pendingEvents.get(id);
    if (resolve) {
      this.pendingEvents.delete(id);
      resolve(delivery);
    }
  }

  private async handleDisconnect(ws: WebSocket): Promise<void> {
    const attachment = attachmentOf(ws);
    if (attachment?.role === "client") {
      this.currentDaemon()?.send(encodeEnvelope({ kind: "close", clientId: attachment.clientId }));
      return;
    }
    if (attachment?.role !== "daemon" || this.currentDaemon(ws) !== null) {
      return;
    }
    for (const { socket, clientId } of this.clients()) {
      socket.send(nodeStatusFrame("offline", clientId));
    }
    for (const id of [...this.pendingEvents.keys()]) {
      this.settleEvent(id, { status: "offline" });
    }
    await userNodesStub(this.env, attachment.userId).nodeDisconnected(attachment.nodeId);
  }

  /** The open daemon socket, ignoring `except` (a socket that is closing). */
  private currentDaemon(except?: WebSocket): WebSocket | null {
    for (const socket of this.ctx.getWebSockets(DAEMON_TAG)) {
      if (socket !== except && socket.readyState === WebSocket.OPEN && attachmentOf(socket)?.role === "daemon") {
        return socket;
      }
    }
    return null;
  }

  private clientSocket(clientId: string): WebSocket | null {
    return this.ctx.getWebSockets(CLIENT_TAG_PREFIX + clientId)[0] ?? null;
  }

  private clients(): { socket: WebSocket; clientId: string }[] {
    const result: { socket: WebSocket; clientId: string }[] = [];
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = attachmentOf(socket);
      if (attachment?.role === "client" && socket.readyState === WebSocket.OPEN) {
        result.push({ socket, clientId: attachment.clientId });
      }
    }
    return result;
  }
}

function attachmentOf(ws: WebSocket): SocketAttachment | null {
  // Every socket this object accepts gets an attachment before it can send a message.
  return (ws.deserializeAttachment() as SocketAttachment | null) ?? null;
}

/** Answers a client request with a relay error; notifications (no id) get no answer. */
function replyWithError(ws: WebSocket, frame: string, code: number, message: string): void {
  const id = requestIdOf(frame);
  if (id !== undefined) {
    ws.send(relayErrorFrame(id, code, message));
  }
}

/** 1005 and 1006 (and other codes below 3000 that are not 1000) may not be sent in a close frame. */
function isSendableCloseCode(code: number): boolean {
  return code === CLOSE_NORMAL || (code >= 3000 && code <= 4999);
}

function newRandomId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_ID_BYTES));
  return prefix + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
