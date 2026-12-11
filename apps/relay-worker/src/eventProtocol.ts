// Webhook event frames, the TypeScript side of packages/relay-protocol-go
// (v2_events.go). Both pass the event sections of
// packages/relay-protocol-go/testdata/v2-fixtures.json.
//
// The relay hands a verified webhook delivery to the daemon as one `event`
// frame and waits for one `eventAck` frame with the same id.

import { type DecodeResult, PROTOCOL_VERSION } from "./protocol";

/** Signature scheme the relay verified: GitHub (X-Hub-Signature-256) or a generic webhook (X-Yishan-Signature-256). */
export type HookSource = "github" | "webhook";

/** What the daemon did with an event. */
export type EventAckStatus = "accepted" | "duplicate" | "rejected";

/** One webhook delivery as the relay received it. */
export type HookEvent = {
  hookId: string;
  source: HookSource;
  /** When the relay received the request (ISO 8601). */
  receivedAt: string;
  /** Forwarded headers, lower-case names, from a fixed allowlist. */
  headers: Record<string, string>;
  /** The raw request body, standard base64. */
  body: string;
};

/** An `event` frame without its version and kind. */
export type EventFrame = { id: string; event: HookEvent };

/** An `eventAck` frame without its version and kind. */
export type EventAck = { id: string; status: EventAckStatus; reason?: string };

/** Upper bound for event ids; same as client ids. */
const MAX_EVENT_ID_LENGTH = 64;
const HOOK_SOURCES: readonly string[] = ["github", "webhook"] satisfies HookSource[];
const ACK_STATUSES: readonly string[] = ["accepted", "duplicate", "rejected"] satisfies EventAckStatus[];

/**
 * How every `eventAck` frame starts. The Go encoder writes fields in a fixed
 * order, so the relay can tell an ack from a client envelope without parsing
 * the (much more frequent) client traffic.
 */
export const EVENT_ACK_PREFIX = `{"v":${PROTOCOL_VERSION},"kind":"eventAck",`;

/** Encodes an `event` frame with the canonical field order shared with the Go encoder (headers sorted by name). */
export function encodeEventFrame(frame: EventFrame): string {
  const { hookId, source, receivedAt, headers, body } = frame.event;
  const sortedHeaders = Object.fromEntries(Object.entries(headers).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return JSON.stringify({
    v: PROTOCOL_VERSION,
    kind: "event",
    id: frame.id,
    event: { hookId, source, receivedAt, headers: sortedHeaders, body },
  });
}

/** Parses and validates one `event` frame. */
export function decodeEventFrame(wire: string): DecodeResult<EventFrame> {
  const head = parseFrameHead(wire, "event");
  if (!head.ok) {
    return head;
  }
  const event = head.value.fields.event as Record<string, unknown> | undefined;
  if (typeof event !== "object" || event === null) {
    return { ok: false, error: "event frame without event" };
  }
  const { hookId, source, receivedAt, headers, body } = event;
  if (typeof hookId !== "string" || hookId === "" || typeof receivedAt !== "string" || receivedAt === "") {
    return { ok: false, error: "event needs hookId and receivedAt" };
  }
  if (typeof source !== "string" || !HOOK_SOURCES.includes(source)) {
    return { ok: false, error: `unknown event source ${String(source)}` };
  }
  if (!isStringRecord(headers) || typeof body !== "string") {
    return { ok: false, error: "event needs headers and body" };
  }
  return {
    ok: true,
    value: { id: head.value.id, event: { hookId, source: source as HookSource, receivedAt, headers, body } },
  };
}

/** Encodes an `eventAck` frame with the canonical field order. */
export function encodeEventAck(ack: EventAck): string {
  const head = { v: PROTOCOL_VERSION, kind: "eventAck", id: ack.id, status: ack.status };
  return JSON.stringify(ack.reason ? { ...head, reason: ack.reason } : head);
}

/** Parses and validates one `eventAck` frame from the daemon. */
export function decodeEventAck(wire: string): DecodeResult<EventAck> {
  const head = parseFrameHead(wire, "eventAck");
  if (!head.ok) {
    return head;
  }
  const { status, reason } = head.value.fields;
  if (typeof status !== "string" || !ACK_STATUSES.includes(status)) {
    return { ok: false, error: `unknown event ack status ${String(status)}` };
  }
  const ack: EventAck = { id: head.value.id, status: status as EventAckStatus };
  if (typeof reason === "string" && reason !== "") {
    ack.reason = reason;
  }
  return { ok: true, value: ack };
}

function parseFrameHead(
  wire: string,
  kind: "event" | "eventAck",
): DecodeResult<{ id: string; fields: Record<string, unknown> }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(wire);
  } catch {
    return { ok: false, error: `${kind} frame is not JSON` };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: `${kind} frame is not an object` };
  }
  const fields = parsed as Record<string, unknown>;
  if (fields.v !== PROTOCOL_VERSION || fields.kind !== kind) {
    return { ok: false, error: `not a v${PROTOCOL_VERSION} ${kind} frame` };
  }
  const id = fields.id;
  if (typeof id !== "string" || id === "" || id.length > MAX_EVENT_ID_LENGTH) {
    return { ok: false, error: `${kind} id must be 1-${MAX_EVENT_ID_LENGTH} characters` };
  }
  return { ok: true, value: { id, fields } };
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((item) => typeof item === "string")
  );
}
