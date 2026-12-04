// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseSubagentLiveTranscripts } from "./agentChatSubagentEvents";

const owner = (...ids: string[]) => ({
  id: "duplicate",
  role: "assistant",
  content: ids.map((id) => ({ type: "toolCall", id, name: "tool", arguments: {} })),
});

const result = (id: string) => ({ id: "duplicate", role: "toolResult", toolCallId: id, content: "ok" });

function parse(messages: unknown[], status?: unknown) {
  return parseSubagentLiveTranscripts({
    method: "setWidget",
    widgetKey: "pi-subagents-live-transcripts",
    widgetLines: [JSON.stringify({ version: 1, agents: [{ childSessionId: "child", messages, status }] })],
  })?.[0];
}

describe("parseSubagentLiveTranscripts", () => {
  it("drops invalid messages", () => {
    const snapshot = parse([null, { role: "bad" }, result("orphan"), owner("pending")]);
    expect(snapshot?.messages).toHaveLength(2);
  });

  it.each(["queued", "starting", "running", "bad", undefined, null])(
    "only preserves explicit valid status %s",
    (status) => {
      const snapshot = parse([], status);
      expect(snapshot?.status).toBe(["queued", "starting", "running"].includes(String(status)) ? status : undefined);
    },
  );

  it("distinguishes a widget clear from malformed input", () => {
    const event = { method: "setWidget", widgetKey: "pi-subagents-live-transcripts" };
    expect(parseSubagentLiveTranscripts(event)).toEqual([]);
    for (const payload of [null, {}, { version: 2, agents: [] }]) {
      expect(parseSubagentLiveTranscripts({ ...event, widgetLines: [JSON.stringify(payload)] })).toBeNull();
    }
  });
});
