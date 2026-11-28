import type { AgentSessionEventEnvelope } from "../daemon/daemonAgentSessionTypes";

/**
 * Orders one session's events by seq. Each event is applied exactly once and
 * in order; a gap in seq means events were missed, so the sequencer holds new
 * events and asks the owner to resync. The owner ends a hold with
 * finishResync, giving either the events that fill the gap (an attach replay)
 * or a new baseline seq after a full reload.
 *
 * A new sequencer starts held: events that arrive before the session's first
 * snapshot wait for its baseline.
 */
export class YsEventSequencer {
  private lastSeq = 0;
  private holding = true;
  private buffered: AgentSessionEventEnvelope[] = [];

  constructor(
    private readonly apply: (envelope: AgentSessionEventEnvelope) => void,
    private readonly onGap: () => void,
  ) {}

  /** The seq of the last applied event, or the baseline. */
  get seq(): number {
    return this.lastSeq;
  }

  /** Whether events are being held for a resync. */
  get isHolding(): boolean {
    return this.holding;
  }

  /** Applies, drops or holds one live event. */
  push(envelope: AgentSessionEventEnvelope): void {
    if (this.holding) {
      this.buffered.push(envelope);
      return;
    }
    if (envelope.seq <= this.lastSeq) {
      return;
    }
    if (envelope.seq !== this.lastSeq + 1) {
      this.holding = true;
      this.buffered.push(envelope);
      this.onGap();
      return;
    }
    this.lastSeq = envelope.seq;
    this.apply(envelope);
  }

  /** Holds new events until finishResync, e.g. while reattaching after a reconnect. */
  beginResync(): void {
    this.holding = true;
  }

  /**
   * Ends a hold. A baseline replaces the last seq (after a full reload, which
   * already covers every event up to it); the replay and then the held events
   * are applied in seq order, and a gap among them starts a new hold.
   */
  finishResync(baselineSeq: number | null, replay: AgentSessionEventEnvelope[] = []): void {
    if (baselineSeq !== null) {
      this.lastSeq = baselineSeq;
    }
    const pending = [...replay, ...this.buffered].sort((a, b) => a.seq - b.seq);
    this.buffered = [];
    this.holding = false;
    for (const [index, envelope] of pending.entries()) {
      this.push(envelope);
      if (this.holding) {
        this.buffered.push(...pending.slice(index + 1));
        return;
      }
    }
  }
}
