import { describe, expect, it } from "vitest";
import { mergeHistory } from "./mergeHistory";
import type { AgentMessage } from "./types";

const message = (id: string, extra: Partial<AgentMessage> = {}): AgentMessage => ({
  id,
  role: "assistant",
  content: id,
  ...extra,
});

const ids = (messages: AgentMessage[]) => messages.map(({ id }) => id);

describe("mergeHistory", () => {
  it("takes order and content from history and keeps the timing the renderer observed", () => {
    const merged = mergeHistory(
      [message("a", { content: "full" }), message("b")],
      [message("b"), message("a", { content: "partial", startedAtMs: 5, durationMs: 7 })],
      {},
    );
    expect(merged).toEqual([message("a", { content: "full", startedAtMs: 5, durationMs: 7 }), message("b")]);
  });

  it("keeps live messages that came after the history response was taken", () => {
    const current = [message("a"), message("b"), message("c")];
    expect(ids(mergeHistory([message("a")], current, { b: true, c: true }))).toEqual(["a", "b", "c"]);
  });

  it("drops messages that history left out, live or loaded", () => {
    const current = [message("compacted"), message("kept"), message("loaded")];
    expect(ids(mergeHistory([message("kept")], current, { compacted: true, kept: true }))).toEqual(["kept"]);
    expect(mergeHistory([], [message("loaded")], {})).toEqual([]);
  });

  it("shows a streamed message once when history names it by its entry id", () => {
    // Streamed under its live id; the history page has it under the entry id.
    const streamed = message("live-1", { entryId: "entry-2", startedAtMs: 5, durationMs: 2000 });
    const merged = mergeHistory([message("entry-1"), message("entry-2")], [message("entry-1"), streamed], {
      "live-1": true,
    });
    expect(ids(merged)).toEqual(["entry-1", "entry-2"]);
    expect(merged[1]).toMatchObject({ startedAtMs: 5, durationMs: 2000 });
  });

  it("shows a message once when history repeats its id", () => {
    expect(ids(mergeHistory([message("a"), message("b"), message("a")], [], {}))).toEqual(["a", "b"]);
  });
});
