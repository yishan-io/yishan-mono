import { describe, expect, it } from "vitest";
import fixtures from "../../../packages/relay-protocol-go/testdata/v2-fixtures.json";
import {
  CLOSE_REPLACED,
  CLOSE_UPGRADE_REQUIRED,
  CODE_FRAME_TOO_LARGE,
  CODE_NODE_OFFLINE,
  type Envelope,
  MAX_CLIENT_FRAME_BYTES,
  MAX_CLIENT_ID_LENGTH,
  MAX_FRAME_BYTES,
  METHOD_AUTH,
  METHOD_NODE_STATUS,
  type NodeStatus,
  PING_FRAME,
  PONG_FRAME,
  PROTOCOL_QUERY_PARAM,
  PROTOCOL_VERSION,
  decodeClientBinary,
  decodeEnvelope,
  encodeClientBinary,
  encodeEnvelope,
  exceedsUtf8Bytes,
  nodeStatusFrame,
  requestIdOf,
} from "./protocol";

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("protocol v2 fixtures (shared with packages/relay-protocol-go)", () => {
  it("uses the same constants", () => {
    expect({
      protocolVersion: PROTOCOL_VERSION,
      protocolQueryParam: PROTOCOL_QUERY_PARAM,
      maxFrameBytes: MAX_FRAME_BYTES,
      maxClientFrameBytes: MAX_CLIENT_FRAME_BYTES,
      maxClientIdLength: MAX_CLIENT_ID_LENGTH,
      closeReplaced: CLOSE_REPLACED,
      closeUpgradeRequired: CLOSE_UPGRADE_REQUIRED,
      pingFrame: PING_FRAME,
      pongFrame: PONG_FRAME,
      methodNodeStatus: METHOD_NODE_STATUS,
      methodAuth: METHOD_AUTH,
      codeNodeOffline: CODE_NODE_OFFLINE,
      codeFrameTooLarge: CODE_FRAME_TOO_LARGE,
    }).toEqual(fixtures.constants);
  });

  it.each(fixtures.envelopes)("encodes and decodes envelope: $name", ({ envelope, wire }) => {
    expect(encodeEnvelope(envelope as Envelope)).toBe(wire);
    expect(decodeEnvelope(wire)).toEqual({ ok: true, value: envelope });
  });

  it.each(fixtures.invalidEnvelopes)("rejects envelope: $name", ({ wire }) => {
    expect(decodeEnvelope(wire).ok).toBe(false);
  });

  it.each(fixtures.binary)("encodes and decodes binary frame: $name", ({ clientId, frameHex, wireHex }) => {
    expect(toHex(encodeClientBinary(clientId, fromHex(frameHex)))).toBe(wireHex);
    const decoded = decodeClientBinary(fromHex(wireHex));
    expect(decoded.ok && { clientId: decoded.value.clientId, frameHex: toHex(decoded.value.frame) }).toEqual({
      clientId,
      frameHex,
    });
  });

  it.each(fixtures.invalidBinary)("rejects binary frame: $name", ({ wireHex }) => {
    expect(decodeClientBinary(fromHex(wireHex)).ok).toBe(false);
  });

  it.each(fixtures.nodeStatus)("builds node status $status", ({ status, clientId, wire }) => {
    expect(nodeStatusFrame(status as NodeStatus, clientId)).toBe(wire);
  });
});

describe("requestIdOf", () => {
  it.each([
    { frame: '{"jsonrpc":"2.0","id":7,"method":"x"}', id: 7 },
    { frame: '{"jsonrpc":"2.0","id":"a","method":"x"}', id: "a" },
    { frame: '{"jsonrpc":"2.0","method":"x"}', id: undefined },
    { frame: '{"jsonrpc":"2.0","id":{"bad":1},"method":"x"}', id: null },
    { frame: "not json", id: null },
    { frame: "[1]", id: null },
  ])("reads $id from $frame", ({ frame, id }) => {
    expect(requestIdOf(frame)).toBe(id);
  });
});

describe("exceedsUtf8Bytes", () => {
  it.each([
    { text: "abc", limit: 3, exceeds: false },
    { text: "abcd", limit: 3, exceeds: true },
    { text: "中文", limit: 6, exceeds: false },
    { text: "中文", limit: 5, exceeds: true },
  ])("$text over $limit bytes is $exceeds", ({ text, limit, exceeds }) => {
    expect(exceedsUtf8Bytes(text, limit)).toBe(exceeds);
  });
});
