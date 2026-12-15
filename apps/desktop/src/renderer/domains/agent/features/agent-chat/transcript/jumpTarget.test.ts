import { buildTranscriptRows } from "@yishan-io/core/agentChat";
import { describe, expect, it } from "vitest";
import type { AgentMessage } from "../../../chat/types";
import { rowIndexOfMessage } from "./jumpTarget";

const messages: AgentMessage[] = [
  { id: "u1", entryId: "e-u1", role: "user", content: "first" },
  { id: "a1", entryId: "e-a1", role: "assistant", content: [{ type: "text", text: "one" }] },
  { id: "a2", entryId: "e-a2", role: "assistant", content: [{ type: "text", text: "two" }] },
  { id: "u2", entryId: "e-u2", role: "user", content: "second" },
];

describe("rowIndexOfMessage", () => {
  it("finds the row that shows a message, by its id or its transcript entry", () => {
    const rows = buildTranscriptRows({ messages, streamingMessage: null, isWorking: false, executions: {} });
    const turn = rows.findIndex((row) => row.id === "a1");
    expect(rowIndexOfMessage(rows, messages, "e-u1")).toBe(0);
    // the second assistant message is part of the turn that starts with the first
    expect(rowIndexOfMessage(rows, messages, "e-a2")).toBe(turn);
    expect(rowIndexOfMessage(rows, messages, "u2")).toBe(rows.length - 1);
    expect(rowIndexOfMessage(rows, messages, "missing")).toBe(-1);
  });
});
