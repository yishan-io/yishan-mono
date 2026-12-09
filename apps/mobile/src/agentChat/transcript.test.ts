import type { AgentSessionEvent, AgentSessionMessage } from "@yishan-io/core/daemon";
import type { SessionSnapshot } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";

import { applySessionEvent, createTranscript, prependMessages } from "@/agentChat/transcript";

const snapshot = { seq: 3, isStreaming: false } as SessionSnapshot;

const assistant = (messageId: string, text: string, entryId?: string): AgentSessionMessage => ({
  role: "assistant",
  messageId,
  entryId,
  timestamp: 0,
  provider: "p",
  model: "m",
  content: [{ type: "text", text }],
});

const envelope = (seq: number, event: AgentSessionEvent) => ({
  sessionId: "s",
  tabId: "s",
  workspaceId: "w",
  seq,
  event,
});

describe("applySessionEvent", () => {
  it("streams a new message's text and replaces it with the finished one", () => {
    let transcript = createTranscript(snapshot, [], false);
    transcript = applySessionEvent(transcript, envelope(4, { type: "agent_start" }));
    transcript = applySessionEvent(transcript, envelope(5, { type: "message_start", message: assistant("m1", "") }));
    for (const [seq, delta] of [
      [6, "Hel"],
      [7, "lo"],
    ] as const) {
      transcript = applySessionEvent(
        transcript,
        envelope(seq, { type: "message_delta", messageId: "m1", contentIndex: 0, kind: "text", phase: "delta", delta }),
      );
    }
    expect(transcript.messages[0]).toMatchObject({ content: [{ type: "text", text: "Hello" }] });
    expect(transcript.isStreaming).toBe(true);

    transcript = applySessionEvent(
      transcript,
      envelope(8, { type: "message_end", message: assistant("m1", "Hello!", "e1") }),
    );
    transcript = applySessionEvent(transcript, envelope(9, { type: "agent_settled" }));
    expect(transcript.messages).toEqual([assistant("m1", "Hello!", "e1")]);
    expect(transcript.isStreaming).toBe(false);
  });

  it("skips events it has applied and deltas for a message already stored", () => {
    let transcript = createTranscript(snapshot, [assistant("m1", "Done", "e1")], false);
    transcript = applySessionEvent(
      transcript,
      envelope(3, { type: "ui_request_end", requestId: "r", outcome: "answered" }),
    );
    expect(transcript.lastSeq).toBe(3);
    transcript = applySessionEvent(
      transcript,
      envelope(4, {
        type: "message_delta",
        messageId: "m1",
        contentIndex: 0,
        kind: "text",
        phase: "delta",
        delta: "!",
      }),
    );
    expect(transcript.messages[0]).toMatchObject({ content: [{ type: "text", text: "Done" }] });
  });

  it("follows a question waiting for the user and the session's end", () => {
    let transcript = createTranscript(snapshot, [], false);
    transcript = applySessionEvent(transcript, envelope(4, { type: "ui_request", request: {} as never }));
    expect(transcript.isWaiting).toBe(true);
    transcript = applySessionEvent(transcript, envelope(5, { type: "session_end", reason: "stopped" }));
    expect(transcript).toMatchObject({ isWaiting: false, hasEnded: true });
  });
});

describe("prependMessages", () => {
  it("adds older messages before the shown ones without repeating any", () => {
    const transcript = createTranscript(snapshot, [assistant("m2", "b")], true);
    const next = prependMessages(transcript, [assistant("m1", "a"), assistant("m2", "b")], false);
    expect(next.messages.map((message) => message.messageId)).toEqual(["m1", "m2"]);
    expect(next.hasMore).toBe(false);
  });
});
