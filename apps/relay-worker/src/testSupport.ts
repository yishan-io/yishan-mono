// Helpers for the Worker tests (src/*.test.ts). Not imported by the Worker.
import { SELF } from "cloudflare:test";
import { sign } from "hono/jwt";
import { type Envelope, decodeEnvelope, encodeEnvelope } from "./protocol";

/** Secret, issuer and audience the tests sign with; match vitest.config.ts and wrangler.toml. */
export const TEST_TOKEN_SETTINGS = {
  secret: "test-secret",
  issuer: "https://api.yishan.io",
  audience: "api-service",
} as const;

const TOKEN_TTL_SECONDS = 900;
const MESSAGE_TIMEOUT_MS = 2000;
const QUIET_PERIOD_MS = 100;

/** Signs a token like api-service does; `type` defaults to an access token. */
export async function signTestToken(
  userId: string,
  overrides: { type?: string; secret?: string; extra?: Record<string, unknown> } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    type: overrides.type ?? "access",
    sub: userId,
    sid: "session-1",
    scope: "",
    iss: TEST_TOKEN_SETTINGS.issuer,
    aud: TEST_TOKEN_SETTINGS.audience,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
    ...overrides.extra,
  };
  return sign(claims, overrides.secret ?? TEST_TOKEN_SETTINGS.secret, "HS256");
}

/** A WebSocket opened through the Worker, with a queue of received text frames. */
export class TestSocket {
  private readonly messages: string[] = [];
  private readonly waiters: ((message: string) => void)[] = [];
  /** Resolves with the close code and reason once the relay closes the socket. */
  readonly closed: Promise<{ code: number; reason: string }>;

  constructor(readonly ws: WebSocket) {
    this.closed = new Promise((resolve) => {
      ws.addEventListener("close", (event) => resolve({ code: event.code, reason: event.reason }));
    });
    ws.addEventListener("message", (event) => {
      const text = typeof event.data === "string" ? event.data : "<binary>";
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(text);
      } else {
        this.messages.push(text);
      }
    });
    ws.accept();
  }

  send(text: string): void {
    this.ws.send(text);
  }

  /** The next text frame, failing the test when none arrives in time. */
  next(): Promise<string> {
    const queued = this.messages.shift();
    if (queued !== undefined) {
      return Promise.resolve(queued);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no message within timeout")), MESSAGE_TIMEOUT_MS);
      this.waiters.push((message) => {
        clearTimeout(timer);
        resolve(message);
      });
    });
  }

  async nextJson(): Promise<unknown> {
    return JSON.parse(await this.next());
  }

  /** The next frame decoded as a v2 envelope (daemon side). */
  async nextEnvelope(): Promise<Envelope> {
    const decoded = decodeEnvelope(await this.next());
    if (!decoded.ok) {
      throw new Error(`invalid envelope: ${decoded.error}`);
    }
    return decoded.value;
  }

  /** Sends one daemon reply to a client in an envelope. */
  replyTo(clientId: string, payload: string): void {
    this.ws.send(encodeEnvelope({ kind: "msg", clientId, payload }));
  }

  /** Waits briefly and returns whatever arrived; for asserting that nothing did. */
  async drain(): Promise<string[]> {
    await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MS));
    return this.messages.splice(0);
  }

  close(): void {
    this.ws.close(1000, "test done");
  }
}

/** Opens a WebSocket on `path`. Returns the HTTP response when the upgrade is refused. */
export async function openSocket(path: string, token?: string): Promise<TestSocket | Response> {
  const headers: Record<string, string> = { Upgrade: "websocket" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await SELF.fetch(`http://relay.test${path}`, { headers });
  return response.webSocket ? new TestSocket(response.webSocket) : response;
}

/** Opens a WebSocket that the test expects to be accepted. */
export async function connect(path: string, token?: string): Promise<TestSocket> {
  const result = await openSocket(path, token);
  if (!(result instanceof TestSocket)) {
    throw new Error(`upgrade refused: ${result.status} ${await result.text()}`);
  }
  return result;
}

/** Connects a v2 daemon for (userId, nodeId). */
export async function connectDaemon(userId: string, nodeId: string): Promise<TestSocket> {
  return connect(`/ws?nodeId=${nodeId}&protocol=2&version=0.28.0`, await signTestToken(userId));
}

/** Connects a client and reads its first node status. */
export async function connectClient(userId: string, nodeId: string): Promise<{ socket: TestSocket; status: unknown }> {
  const socket = await connect(`/client/ws?nodeId=${nodeId}`, await signTestToken(userId));
  return { socket, status: await socket.nextJson() };
}
