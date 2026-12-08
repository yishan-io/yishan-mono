type Listener = (event: { data?: unknown }) => void;

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;

/** A WebSocket stand-in for tests: the test opens it, sends it frames and drops it. */
export class FakeSocket {
  readyState = CONNECTING;
  binaryType = "blob";
  readonly sent: string[] = [];
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(readonly url: string) {}

  addEventListener(type: string, listener: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.readyState === CLOSED) {
      return;
    }
    this.readyState = CLOSED;
    this.emit("close", {});
  }

  /** The relay accepted the connection. */
  open(): void {
    this.readyState = OPEN;
    this.emit("open", {});
  }

  /** A text frame from the relay. */
  receive(frame: unknown): void {
    this.emit("message", { data: typeof frame === "string" ? frame : JSON.stringify(frame) });
  }

  /** The connection failed (the network went away, or the relay refused it). */
  fail(): void {
    this.emit("error", {});
    this.close();
  }

  /** The JSON-RPC requests sent so far. */
  requests(): { id: string; method: string }[] {
    return this.sent.flatMap((frame) => {
      const message = JSON.parse(frame) as { id?: string; method: string };
      return message.id ? [{ id: message.id, method: message.method }] : [];
    });
  }

  private emit(type: string, event: { data?: unknown }): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event);
    }
  }
}

/** A socket factory that records every socket it creates. */
export function createFakeSocketFactory(): { create: (url: string) => WebSocket; sockets: FakeSocket[] } {
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    create: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  };
}

/** The relay's `relay.nodeStatus` notification. */
export function nodeStatusFrame(status: "online" | "offline"): string {
  return JSON.stringify({ jsonrpc: "2.0", method: "relay.nodeStatus", params: { status, clientId: "c_1" } });
}
