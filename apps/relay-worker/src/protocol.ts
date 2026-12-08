// Relay protocol v2, the TypeScript side of packages/relay-protocol-go (v2.go,
// v2_codec.go). Both implementations pass the shared fixtures in
// packages/relay-protocol-go/testdata/v2-fixtures.json.
//
// The relay wraps each client text frame in an envelope for the daemon and
// unwraps the daemon's envelopes for clients. The envelope payload is opaque:
// the relay never parses or logs it.

/** Relay protocol version the daemon announces on /ws. */
export const PROTOCOL_VERSION = 2;
/** The /ws query parameter carrying PROTOCOL_VERSION. */
export const PROTOCOL_QUERY_PARAM = "protocol";

/** Largest frame, envelope included, that any side may send to the relay (Cloudflare's receive limit). */
export const MAX_FRAME_BYTES = 32 * 1024 * 1024;
/** Largest frame a client may send; keeps every wrapped client frame below MAX_FRAME_BYTES. */
export const MAX_CLIENT_FRAME_BYTES = 1024 * 1024;
/** Upper bound for client ids, so they fit a Durable Object WebSocket tag. */
export const MAX_CLIENT_ID_LENGTH = 64;

/** Heartbeat request; the relay answers PONG_FRAME by exact text match without waking up. */
export const PING_FRAME = '{"jsonrpc":"2.0","method":"relay.ping"}';
/** Heartbeat answer to PING_FRAME. */
export const PONG_FRAME = '{"jsonrpc":"2.0","method":"relay.pong"}';

/** Notification telling clients whether the daemon is connected. */
export const METHOD_NODE_STATUS = "relay.nodeStatus";
/** Reserved for in-connection token renewal; not implemented in v2. */
export const METHOD_AUTH = "relay.auth";

/** Close code for a daemon connection replaced by a newer one for the same node. */
export const CLOSE_REPLACED = 4000;
/** Close code for a daemon that does not speak PROTOCOL_VERSION. */
export const CLOSE_UPGRADE_REQUIRED = 4426;

/** JSON-RPC error code: the daemon is not connected. */
export const CODE_NODE_OFFLINE = -32002;
/** JSON-RPC error code: a frame is above the relay frame limits. */
export const CODE_FRAME_TOO_LARGE = -32003;

/** Daemon connection status sent with METHOD_NODE_STATUS. */
export type NodeStatus = "online" | "offline";

/** What an envelope means: a client connected, a client frame, or a client gone. */
export type EnvelopeKind = "open" | "msg" | "close";

/** One text frame between the relay and the daemon. */
export type Envelope =
  | { kind: "open" | "close"; clientId: string }
  | { kind: "msg"; clientId: string; payload: string };

/** Result of decoding a frame: the value, or why the frame is invalid. */
export type DecodeResult<T> = { ok: true; value: T } | { ok: false; error: string };

const CLIENT_ID_PATTERN = /^[!-~]+$/;
const CLIENT_ID_TERMINATOR = 0;
const textEncoder = new TextEncoder();

/** Reports why a client id is unusable, or null when it is valid. */
export function clientIdError(clientId: unknown): string | null {
  if (typeof clientId !== "string" || clientId.length === 0 || clientId.length > MAX_CLIENT_ID_LENGTH) {
    return "client id must be 1-64 characters";
  }
  return CLIENT_ID_PATTERN.test(clientId) ? null : "client id has invalid characters";
}

/** Encodes an envelope with the canonical field order shared with the Go encoder. */
export function encodeEnvelope(envelope: Envelope): string {
  const head = { v: PROTOCOL_VERSION, kind: envelope.kind, clientId: envelope.clientId };
  return JSON.stringify(envelope.kind === "msg" ? { ...head, payload: envelope.payload } : head);
}

/** Parses and validates one envelope from the daemon. Unknown fields are ignored. */
export function decodeEnvelope(wire: string): DecodeResult<Envelope> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(wire);
  } catch {
    return { ok: false, error: "envelope is not JSON" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "envelope is not an object" };
  }
  const fields = parsed as Record<string, unknown>;
  if (fields.v !== PROTOCOL_VERSION) {
    return { ok: false, error: `unsupported envelope version ${String(fields.v)}` };
  }
  const idError = clientIdError(fields.clientId);
  if (idError !== null) {
    return { ok: false, error: idError };
  }
  const clientId = fields.clientId as string;
  return decodeEnvelopeBody(fields.kind, clientId, fields.payload);
}

function decodeEnvelopeBody(kind: unknown, clientId: string, payload: unknown): DecodeResult<Envelope> {
  if (kind === "msg") {
    if (typeof payload !== "string" || payload.length === 0) {
      return { ok: false, error: "msg needs a non-empty string payload" };
    }
    return { ok: true, value: { kind, clientId, payload } };
  }
  if (kind === "open" || kind === "close") {
    if (payload !== undefined) {
      return { ok: false, error: `${kind} must not carry a payload` };
    }
    return { ok: true, value: { kind, clientId } };
  }
  return { ok: false, error: `unknown envelope kind ${String(kind)}` };
}

/** Prefixes a client's binary frame with its client id: [client id][0x00][frame]. */
export function encodeClientBinary(clientId: string, frame: Uint8Array): Uint8Array {
  const prefix = textEncoder.encode(clientId);
  const wire = new Uint8Array(prefix.length + 1 + frame.length);
  wire.set(prefix, 0);
  wire[prefix.length] = CLIENT_ID_TERMINATOR;
  wire.set(frame, prefix.length + 1);
  return wire;
}

/** Splits a daemon binary frame into the target client id and the original frame (a view, not a copy). */
export function decodeClientBinary(wire: Uint8Array): DecodeResult<{ clientId: string; frame: Uint8Array }> {
  const end = wire.indexOf(CLIENT_ID_TERMINATOR);
  if (end < 0) {
    return { ok: false, error: "binary frame without client id terminator" };
  }
  // Valid client ids are printable ASCII, so a byte-to-char copy is exact; anything else fails the check below.
  const clientId = String.fromCharCode(...wire.subarray(0, Math.min(end, MAX_CLIENT_ID_LENGTH + 1)));
  const idError = clientIdError(clientId);
  if (idError !== null) {
    return { ok: false, error: idError };
  }
  const frame = wire.subarray(end + 1);
  if (frame.length === 0) {
    return { ok: false, error: "empty binary frame" };
  }
  return { ok: true, value: { clientId, frame } };
}

/** Builds the METHOD_NODE_STATUS notification for a client; it also tells the client its id. */
export function nodeStatusFrame(status: NodeStatus, clientId: string): string {
  return JSON.stringify({ jsonrpc: "2.0", method: METHOD_NODE_STATUS, params: { status, clientId } });
}

/** Builds a JSON-RPC error response from the relay itself (not from the daemon). */
export function relayErrorFrame(id: string | number | null, code: number, message: string): string {
  return JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } });
}

/** Returns true when a string is above `limit` bytes in UTF-8, without encoding short strings. */
export function exceedsUtf8Bytes(text: string, limit: number): boolean {
  // A UTF-16 code unit takes 1-3 UTF-8 bytes, so only the middle range needs encoding.
  if (text.length > limit) {
    return true;
  }
  if (text.length * 3 <= limit) {
    return false;
  }
  return textEncoder.encode(text).byteLength > limit;
}

/**
 * Reads the JSON-RPC id of a client frame so the relay can answer it with an
 * error: undefined for a notification (no answer), null for a frame that is
 * not a JSON object. Only used on error paths; forwarded frames are never parsed.
 */
export function requestIdOf(frame: string): string | number | null | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(frame);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const id = (parsed as Record<string, unknown>).id;
  if (id === undefined) {
    return undefined;
  }
  return typeof id === "string" || typeof id === "number" ? id : null;
}
