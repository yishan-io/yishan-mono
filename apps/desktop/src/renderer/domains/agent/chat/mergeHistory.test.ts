import { describe, expect, it } from "vitest";
import type { AgentMessage } from "./agentChatTypes";
import { mergeHistory } from "./mergeHistory";

const message = (id: string, extra: Partial<AgentMessage> = {}): AgentMessage => ({
  id,
  role: "assistant",
  content: id,
  ...extra,
});

const lifecycle = (id: string) => message(id, { role: "custom", customType: "pi-subagent-child" });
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

  it("keeps sub-agent lifecycle messages, which history never contains, before the conversation", () => {
    const current = [message("a"), lifecycle("started"), message("b")];
    expect(ids(mergeHistory([message("a"), message("b")], current, {}))).toEqual(["started", "a", "b"]);
  });

  it("shows a message once when history repeats its id", () => {
    expect(ids(mergeHistory([message("a"), message("b"), message("a")], [], {}))).toEqual(["a", "b"]);
  });
});
