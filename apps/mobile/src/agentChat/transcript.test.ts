import type { AgentSessionEvent, AgentSessionMessage } from "@yishan-io/core/daemon";
import type { SessionSnapshot } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";

import { applySessionEvent, createTranscript, prependMessages } from "@/agentChat/transcript";

const snapshot = { seq: 3, isStreaming: false, thinkingLevel: "medium" } as SessionSnapshot;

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

  it("follows a question waiting for the user until it is answered anywhere, and the session's end", () => {
    const request = { requestId: "r1", question: { kind: "confirm", text: "Run it?" } };
    let transcript = createTranscript(snapshot, [], false);
    transcript = applySessionEvent(transcript, envelope(4, { type: "ui_request", request }));
    expect(transcript.pendingRequest).toEqual(request);
    // The end of another request leaves this one waiting.
    transcript = applySessionEvent(
      transcript,
      envelope(5, { type: "ui_request_end", requestId: "r0", outcome: "answered" }),
    );
    expect(transcript.pendingRequest).toEqual(request);
    transcript = applySessionEvent(
      transcript,
      envelope(6, { type: "ui_request_end", requestId: "r1", outcome: "answered" }),
    );
    expect(transcript.pendingRequest).toBeNull();
    transcript = applySessionEvent(transcript, envelope(7, { type: "ui_request", request }));
    transcript = applySessionEvent(transcript, envelope(8, { type: "session_end", reason: "stopped" }));
    expect(transcript).toMatchObject({ pendingRequest: null, hasEnded: true });
  });
});

describe("one message read from a page and seen as an event", () => {
  const user = (messageId: string, entryId?: string): AgentSessionMessage => ({
    role: "user",
    messageId,
    entryId,
    timestamp: 0,
    content: [{ type: "text", text: "hello world" }],
  });

  it("is shown once when the page already has it", () => {
    // The page stores it under its entry id; the live event has a random id and gets the entry id at its end.
    let transcript = createTranscript(snapshot, [user("e1", "e1")], false);
    transcript = applySessionEvent(transcript, envelope(4, { type: "message_start", message: user("live-1") }));
    transcript = applySessionEvent(transcript, envelope(5, { type: "message_end", message: user("live-1", "e1") }));
    expect(transcript.messages).toEqual([user("live-1", "e1")]);
  });

  it("is shown once when it arrived live before an older page with it", () => {
    let transcript = createTranscript(snapshot, [], true);
    transcript = applySessionEvent(transcript, envelope(4, { type: "message_end", message: user("live-1", "e1") }));
    transcript = prependMessages(transcript, [user("e1", "e1")], false);
    expect(transcript.messages).toHaveLength(1);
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

describe("model and thinking level", () => {
  const model = { provider: "anthropic", id: "opus", name: "Opus", reasoning: true, supportsImages: true };

  it("starts from the snapshot and follows changes made on either side", () => {
    let transcript = createTranscript({ ...snapshot, model }, [], false);
    expect(transcript.model).toEqual(model);
    expect(transcript.thinkingLevel).toBe("medium");
    const other = { ...model, id: "haiku", name: "Haiku", reasoning: false };
    transcript = applySessionEvent(transcript, envelope(4, { type: "model_changed", model: other }));
    transcript = applySessionEvent(transcript, envelope(5, { type: "thinking_level_changed", level: "high" }));
    expect(transcript.model).toEqual(other);
    expect(transcript.thinkingLevel).toBe("high");
  });

  it("has no model when the snapshot names none, and skips a stale change", () => {
    let transcript = createTranscript(snapshot, [], false);
    expect(transcript.model).toBeNull();
    transcript = applySessionEvent(transcript, envelope(2, { type: "thinking_level_changed", level: "off" }));
    expect(transcript.thinkingLevel).toBe("medium");
  });
});

describe("createTranscript", () => {
  it("takes a Claude Code chat's commands and subagents, and none for ys", () => {
    const commands = [{ name: "shout", description: "Shout" }];
    const subagents = [{ name: "pirate", description: "Talks like a pirate" }];
    const claude = createTranscript({ ...snapshot, agent: "claude", cwd: "/w", commands, subagents }, [], false);
    expect(claude).toMatchObject({ isClaude: true, cwd: "/w", commands, subagents });
    expect(createTranscript(snapshot, [], false)).toMatchObject({ isClaude: false, commands: [], subagents: [] });
  });
});
