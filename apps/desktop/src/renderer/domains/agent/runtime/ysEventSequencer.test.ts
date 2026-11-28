import { describe, expect, it, vi } from "vitest";
import type { AgentSessionEventEnvelope } from "../daemon/daemonAgentSessionTypes";
import { YsEventSequencer } from "./ysEventSequencer";

function envelope(seq: number): AgentSessionEventEnvelope {
  return { sessionId: "s", tabId: "t", workspaceId: "w", seq, event: { type: "turn_start", turnIndex: seq } };
}

function setup() {
  const applied: number[] = [];
  const onGap = vi.fn();
  const sequencer = new YsEventSequencer((e) => applied.push(e.seq), onGap);
  return { sequencer, applied, onGap };
}

describe("YsEventSequencer", () => {
  it("holds events until the baseline, then applies the newer ones in order", () => {
    const { sequencer, applied } = setup();
    sequencer.push(envelope(6));
    sequencer.push(envelope(5));
    sequencer.push(envelope(4));
    expect(applied).toEqual([]);
    sequencer.finishResync(4);
    expect(applied).toEqual([5, 6]);
    expect(sequencer.seq).toBe(6);
  });

  it("drops duplicates and asks for one resync on a gap", () => {
    const { sequencer, applied, onGap } = setup();
    sequencer.finishResync(0);
    sequencer.push(envelope(1));
    sequencer.push(envelope(1));
    sequencer.push(envelope(3));
    sequencer.push(envelope(4));
    expect(applied).toEqual([1]);
    expect(onGap).toHaveBeenCalledTimes(1);
    expect(sequencer.isHolding).toBe(true);
  });

  it("fills a gap from the replay, then applies the held events", () => {
    const { sequencer, applied } = setup();
    sequencer.finishResync(1);
    sequencer.push(envelope(4));
    sequencer.finishResync(null, [envelope(2), envelope(3), envelope(4)]);
    expect(applied).toEqual([2, 3, 4]);
    expect(sequencer.isHolding).toBe(false);
  });

  it("takes a reload's baseline and drops events it already covers", () => {
    const { sequencer, applied } = setup();
    sequencer.finishResync(1);
    sequencer.beginResync();
    sequencer.push(envelope(3));
    sequencer.push(envelope(9));
    sequencer.push(envelope(10));
    sequencer.finishResync(8);
    expect(applied).toEqual([9, 10]);
  });

  it("holds again when the replay itself leaves a gap", () => {
    const { sequencer, applied, onGap } = setup();
    sequencer.finishResync(1);
    sequencer.beginResync();
    sequencer.push(envelope(6));
    sequencer.finishResync(null, [envelope(2), envelope(4)]);
    expect(applied).toEqual([2]);
    expect(onGap).toHaveBeenCalledTimes(1);
    sequencer.finishResync(null, [envelope(3), envelope(5)]);
    expect(applied).toEqual([2, 3, 4, 5, 6]);
  });
});
