import type { TurnRow } from "@yishan-io/core/agentChat";
import type { AgentSessionMessage } from "@yishan-io/core/daemon";
import type { SessionSnapshot } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";

import { type Transcript, createTranscript, prependMessages } from "@/agentChat/transcript";
import { buildRows, lastTurnError, toAgentMessage } from "@/agentChat/transcriptRows";

const user = (messageId: string, text: string, timestamp: number): AgentSessionMessage => ({
  role: "user",
  messageId,
  entryId: messageId,
  timestamp,
  content: [{ type: "text", text }],
});

type AssistantFields = { content: Extract<AgentSessionMessage, { role: "assistant" }>["content"]; entryId?: string };

const assistant = (messageId: string, timestamp: number, fields: AssistantFields, durationMs = 1000) =>
  ({
    role: "assistant",
    messageId,
    timestamp,
    provider: "p",
    model: "m",
    durationMs,
    ...fields,
  }) as AgentSessionMessage;

const toolResult = (callId: string, timestamp: number): AgentSessionMessage => ({
  role: "toolResult",
  messageId: `r-${callId}`,
  entryId: `r-${callId}`,
  timestamp,
  toolCallId: callId,
  toolName: "read",
  isError: false,
  content: [{ type: "text", text: "file contents" }],
});

const transcriptOf = (messages: AgentSessionMessage[], isStreaming = false): Transcript => ({
  ...createTranscript({ seq: 0, isStreaming } as SessionSnapshot, messages, false),
});

const session = [
  user("u1", "Fix the bug", 1_000),
  assistant("a1", 2_000, {
    entryId: "a1",
    content: [
      { type: "thinking", thinking: "Look at the file first." },
      { type: "toolCall", id: "c1", name: "read", arguments: { path: "src/app.ts" } },
    ],
  }),
  toolResult("c1", 3_000),
  assistant("a2", 4_000, { entryId: "a2", content: [{ type: "text", text: "Fixed it." }] }, 2_000),
];

describe("buildRows", () => {
  it("groups a finished answer into one turn with its tool group and the closing text as summary", () => {
    const rows = buildRows(transcriptOf(session));
    expect(rows.map((row) => row.kind)).toEqual(["user", "turn"]);
    const turn = rows[1] as TurnRow;
    expect(turn.isWorking).toBe(false);
    expect(turn.workedDurationMs).toBe(4_000);
    expect(turn.blocks).toHaveLength(1);
    expect(turn.blocks[0]).toMatchObject({ kind: "group", summaryItems: [{ key: "read", count: 1 }] });
    expect(turn.summary).toMatchObject({ text: "Fixed it.", isStreaming: false });
  });

  it("marks the open turn working and its unsaved last answer streaming", () => {
    const streaming = assistant("live", 4_000, { content: [{ type: "text", text: "Fix" }] });
    const rows = buildRows(transcriptOf([...session.slice(0, 3), streaming], true));
    const turn = rows[1] as TurnRow;
    expect(turn.isWorking).toBe(true);
    expect(turn.startedAtMs).toBe(2_000);
    expect(turn.workedDurationMs).toBeNull();
    expect(turn.summary).toMatchObject({ text: "Fix", isStreaming: true });
  });

  it("reuses unchanged rows, and older messages read later give the same turns", () => {
    const full = transcriptOf(session);
    const first = buildRows(full);
    expect(buildRows(full, first)).toEqual(first);
    expect(buildRows(full, first)[1]).toBe(first[1]);

    const partial = prependMessages(transcriptOf(session.slice(2)), session.slice(0, 2), false);
    expect(buildRows(partial)).toEqual(first);
  });
});

describe("toAgentMessage", () => {
  it("drops compaction summaries and reads images as a placeholder", () => {
    expect(
      toAgentMessage({ role: "compactionSummary", messageId: "c", timestamp: 0, summary: "s", tokensBefore: 1 }),
    ).toBeNull();
    const message = toAgentMessage({
      role: "user",
      messageId: "u",
      timestamp: 0,
      content: [{ type: "image", data: "", mimeType: "image/png" }],
    });
    expect(message?.content).toEqual([{ type: "text", text: "[image]" }]);
  });

  it("keeps a tool call whose arguments are not an object, with none", () => {
    const message = toAgentMessage(
      assistant("a", 0, { content: [{ type: "toolCall", id: "c", name: "bash", arguments: "oops" }] }),
    );
    expect(message?.content).toEqual([{ type: "toolCall", id: "c", name: "bash", arguments: {} }]);
  });
});

describe("lastTurnError", () => {
  it("reports the error that ended the last answer", () => {
    const failed = assistant("a3", 5_000, { entryId: "a3", content: [] });
    const withError = { ...failed, stopReason: "error", errorMessage: "Rate limited" } as AgentSessionMessage;
    expect(lastTurnError(transcriptOf([...session, withError]))).toBe("Rate limited");
  });

  it("reports nothing after a good answer or once the user writes again", () => {
    expect(lastTurnError(transcriptOf(session))).toBeNull();
    const failed = { ...session[3], stopReason: "error", errorMessage: "x" } as AgentSessionMessage;
    expect(lastTurnError(transcriptOf([failed, user("u2", "again", 9_000)]))).toBeNull();
  });
});
