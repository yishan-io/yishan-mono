import { describe, expect, it } from "vitest";
import fixtures from "../../../packages/relay-protocol-go/testdata/v2-fixtures.json";
import {
  EVENT_ACK_PREFIX,
  type EventAck,
  type EventFrame,
  decodeEventAck,
  decodeEventFrame,
  encodeEventAck,
  encodeEventFrame,
} from "./eventProtocol";

// JSON imports type each fixture's headers separately; the frames are EventFrames.
const eventFrames = fixtures.eventFrames as unknown as { name: string; frame: EventFrame; wire: string }[];

describe("event frame fixtures (shared with packages/relay-protocol-go)", () => {
  it.each(eventFrames)("encodes and decodes event frame: $name", ({ frame, wire }) => {
    expect(encodeEventFrame(frame)).toBe(wire);
    expect(decodeEventFrame(wire)).toEqual({ ok: true, value: frame });
  });

  it("sorts headers like the Go encoder", () => {
    for (const { frame, wire } of eventFrames) {
      const reversed = Object.fromEntries(Object.entries(frame.event.headers).reverse());
      expect(encodeEventFrame({ ...frame, event: { ...frame.event, headers: reversed } })).toBe(wire);
    }
  });

  it.each(fixtures.eventAcks)("encodes and decodes event ack: $name", ({ ack, wire }) => {
    expect(encodeEventAck(ack as EventAck)).toBe(wire);
    expect(decodeEventAck(wire)).toEqual({ ok: true, value: ack });
    expect(wire.startsWith(EVENT_ACK_PREFIX)).toBe(true);
  });

  it.each(fixtures.invalidEventFrames)("rejects event frame: $name", ({ wire }) => {
    expect(decodeEventFrame(wire).ok).toBe(false);
  });

  it.each(fixtures.invalidEventAcks)("rejects event ack: $name", ({ wire }) => {
    expect(decodeEventAck(wire).ok).toBe(false);
  });

  it("does not take client envelopes for acks", () => {
    for (const { wire } of fixtures.envelopes) {
      expect(wire.startsWith(EVENT_ACK_PREFIX)).toBe(false);
    }
  });
});
