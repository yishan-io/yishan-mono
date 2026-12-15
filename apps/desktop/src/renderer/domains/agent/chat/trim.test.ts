import { describe, expect, it } from "vitest";
import { MAX_PER_TAB_AGGREGATE_UTF8_BYTES, MAX_SUBAGENT_AGGREGATE_UTF8_BYTES } from "./budget";
import { MAX_MESSAGES_PER_TAB, cutMessages, trimSessionMessages, trimSubagentLiveTranscripts } from "./trim";
import type { AgentMessage } from "./types";

const user = (id: string, bytes = 1): AgentMessage => ({ id, role: "user", content: "x".repeat(bytes) });
const users = (count: number) => Array.from({ length: count }, (_, index) => user(`u${index}`));
const owner = (...callIds: string[]): AgentMessage => ({
  id: `owner-${callIds}`,
  role: "assistant",
  content: callIds.map((id) => ({ type: "toolCall", id, name: "read", arguments: {} })),
});

const result = (toolCallId: string): AgentMessage => ({
  id: `r-${toolCallId}`,
  role: "toolResult",
  toolCallId,
  content: "",
});

const ids = (messages: AgentMessage[] | undefined) => messages?.map(({ id }) => id);

describe("cutMessages", () => {
  it("removes results together with their calls, and nothing without a cut", () => {
    const messages = [owner("a", "b"), result("a"), user("u"), result("b"), owner("c"), result("c"), result("orphan")];
    expect(ids(cutMessages(messages, 2))).toEqual(["u", "owner-c", "r-c", "r-orphan"]);
    expect(cutMessages(messages, 0)).toBe(messages);
  });
});

describe("trimSessionMessages", () => {
  it("keeps the newest messages within the count limit", () => {
    const messages = users(MAX_MESSAGES_PER_TAB);
    expect(trimSessionMessages(messages)).toBe(messages);
    expect(trimSessionMessages([owner("a"), ...messages])).toEqual(messages);
  });

  it("keeps the newest messages within the byte limit, and the last one always", () => {
    const half = MAX_PER_TAB_AGGREGATE_UTF8_BYTES / 2;
    expect(ids(trimSessionMessages([user("a"), user("b", half), user("c", half)]))).toEqual(["b", "c"]);
    expect(ids(trimSessionMessages([user("a"), user("b", half * 3)]))).toEqual(["b"]);
  });

  it("keeps older messages loaded on purpose, from the one named on", () => {
    const messages = [user("old"), user("older-kept"), ...users(MAX_MESSAGES_PER_TAB)];
    expect(ids(trimSessionMessages(messages, "older-kept"))?.slice(0, 2)).toEqual(["older-kept", "u0"]);
    expect(trimSessionMessages(messages, "unknown")).toHaveLength(MAX_MESSAGES_PER_TAB);
  });
});

describe("trimSubagentLiveTranscripts", () => {
  it("keeps the newest messages of a child", () => {
    expect(trimSubagentLiveTranscripts({ child: [owner("a"), ...users(99), result("a")] }).child).toEqual(users(99));
  });

  it("keeps the last children by id", () => {
    const children = Array.from({ length: 21 }, (_, index) => `child-${String(index).padStart(2, "0")}`);
    const kept = trimSubagentLiveTranscripts(Object.fromEntries(children.map((id) => [id, [user(id)]])));
    expect(Object.keys(kept)).toEqual(children.slice(1));
  });

  it("keeps the children that fit the byte limit, at least one", () => {
    const half = MAX_SUBAGENT_AGGREGATE_UTF8_BYTES / 2;
    const transcripts = { a: [user("a")], b: [user("b", half)], c: [user("c", half)] };
    expect(Object.keys(trimSubagentLiveTranscripts(transcripts))).toEqual(["b", "c"]);
    expect(Object.keys(trimSubagentLiveTranscripts({ a: [user("a")], z: [user("z", half * 3)] }))).toEqual(["z"]);
  });
});
