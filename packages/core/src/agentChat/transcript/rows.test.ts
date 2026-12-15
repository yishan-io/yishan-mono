import { describe, expect, it } from "vitest";
import type { AgentContentBlock, AgentMessage } from "../messageTypes";
import { type TranscriptInput, buildTranscriptRows, getContextTokens } from "./rows";
import type { TranscriptRow, TurnBlock } from "./types";

const user = (id: string, timestamp?: number): AgentMessage => ({ id, role: "user", content: id, timestamp });
const answer = (id: string, content: AgentMessage["content"], extra: Partial<AgentMessage> = {}): AgentMessage => ({
  id,
  role: "assistant",
  content,
  ...extra,
});

const result = (toolCallId: string | undefined): AgentMessage => ({
  id: `result-${toolCallId}`,
  role: "toolResult",
  toolCallId,
  content: "out",
});

const completion: AgentMessage = {
  id: "notice",
  role: "custom",
  customType: "subagent-completion",
  display: true,
  content: "done",
  details: { version: 1, agentId: "a", agentName: "Reader", status: "completed" },
};

const text = (value: string): AgentContentBlock => ({ type: "text", text: value });
const thinking = (value: string): AgentContentBlock => ({ type: "thinking", thinking: value });
const call = (id: string, name = "read"): AgentContentBlock => ({ type: "toolCall", id, name, arguments: {} });

const build = (messages: AgentMessage[], input: Partial<TranscriptInput> = {}) =>
  buildTranscriptRows({ messages, ...input });
const turns = (rows: TranscriptRow[]) => rows.filter((row) => row.kind === "turn");

/** Writes blocks compactly: text as is, thinking as "~text", groups as "[member,member]". */
const write = (blocks: readonly TurnBlock[] = []) =>
  blocks.map((block) => {
    if (block.kind === "text") return block.text;
    if (block.kind === "thinking") return `~${block.text}`;
    return `[${block.members.map((member) => (member.kind === "card" ? member.callId : `~${member.text}`))}]`;
  });

describe("rows", () => {
  it("makes one turn of the answers between other rows and folds results into their calls", () => {
    const rows = build([user("u"), answer("a", [call("c")]), result("c"), answer("b", "done"), user("v")]);
    expect(rows.map(({ kind, id }) => [kind, id])).toEqual([
      ["user", "u"],
      ["turn", "a"],
      ["user", "v"],
    ]);
  });

  it("shows results without a visible call and sub-agent completions on their own", () => {
    const rows = build([result("gone"), result(undefined), completion]);
    expect(rows.map(({ kind }) => kind)).toEqual(["toolResult", "toolResult", "completion"]);
  });

  it("skips hidden custom messages and answers that failed before they said anything", () => {
    const hidden: AgentMessage = { id: "h", role: "custom", customType: "other", content: "x" };
    const failed = answer("e", [], { stopReason: "error", errorMessage: "offline" });
    expect(build([hidden, failed])).toEqual([]);
    expect(build([{ ...failed, content: [text("partial")] }])).toHaveLength(1);
  });
});

describe("turn content", () => {
  it("keeps the closing text as summary and groups calls with the thinking before them", () => {
    const [turn] = turns(
      build([
        answer("a", [thinking("plan"), text("intro"), call("1"), call("2")]),
        answer("b", [thinking("more"), call("3"), text("end"), text("bye")]),
      ]),
    );
    expect(write(turn?.blocks)).toEqual(["intro", "[~plan,1,2,~more,3]"]);
    expect(turn?.summary).toEqual({ text: "end\nbye", thinking: [], isStreaming: false });
  });

  it("keeps the thinking of a pure answer next to its summary", () => {
    const [turn] = turns(build([answer("a", [call("1")]), answer("b", [thinking("so"), text("end")])]));
    expect(write(turn?.blocks)).toEqual(["[1]"]);
    expect(write(turn?.summary?.thinking)).toEqual(["~so"]);
  });

  it("separates groups by text and leaves thinking without calls outside of groups", () => {
    const [turn] = turns(
      build([answer("a", [call("1"), thinking("t")]), answer("b", [text("mid")]), answer("c", [call("2")])]),
    );
    expect(write(turn?.blocks)).toEqual(["[1]", "~t", "mid", "[2]"]);
  });

  it("summarizes a group by kind, in the order first seen", () => {
    const calls = [call("1", "bash"), call("2"), call("3"), call("4", "edit"), call("5", "write"), call("6", "x")];
    calls.push(call("7", "grep"), call("8", "find"), call("9", "ls"));
    const [group] = turns(build([answer("a", calls)]))[0]?.blocks ?? [];
    expect(group?.kind === "group" && group.summaryItems).toEqual([
      { key: "bash", count: 1 },
      { key: "read", count: 2 },
      { key: "edited", count: 2 },
      { key: "used", toolName: "x", count: 1 },
      { key: "searched", count: 2 },
      { key: "listed", count: 1 },
    ]);
  });

  it("summarizes an MCP server's tools as the server's", () => {
    const calls = [call("1", "mcp__ocu__click"), call("2", "mcp__ocu__type_text"), call("3", "mcp__docs__search")];
    const [group] = turns(build([answer("a", calls)]))[0]?.blocks ?? [];
    expect(group?.kind === "group" && group.summaryItems).toEqual([
      { key: "used", toolName: "ocu", count: 2 },
      { key: "used", toolName: "docs", count: 1 },
    ]);
  });

  it("reads the summary from a thinking signature", () => {
    const signed = (signature: string): AgentContentBlock =>
      ({ ...thinking("Plan"), thinkingSignature: signature }) as AgentContentBlock;
    const shown = (signature: string) => turns(build([answer("a", [signed(signature)])]))[0]?.summary?.thinking[0];
    expect(shown('{"summary":[{"text":"**Plan**"}]}')).toMatchObject({ summary: "Plan", hasDetails: false });
    expect(shown("opaque")).toMatchObject({ summary: null, hasDetails: true });
  });
});

describe("working and timing", () => {
  const timed = (id: string, startedAtMs: number, durationMs?: number) => answer(id, id, { startedAtMs, durationMs });

  it("works while a message streams or the last turn goes on", () => {
    const streaming = answer("b", "typing");
    const rows = build([answer("a", "x"), user("u"), streaming], { streamingMessage: streaming });
    expect(turns(rows).map((turn) => turn.isWorking)).toEqual([false, true]);
    expect(turns(build([user("u"), answer("a", "x")], { isWorking: true }))[0]?.isWorking).toBe(true);
    expect(turns(build([answer("a", "x"), user("u")], { isWorking: true }))[0]?.isWorking).toBe(false);
  });

  it("counts from the first answer, or from the question without an observed start", () => {
    const options = { isWorking: true };
    expect(turns(build([user("u", 5), timed("a", 10)], options))[0]?.startedAtMs).toBe(10);
    expect(turns(build([user("u", 5), answer("a", "x")], options))[0]?.startedAtMs).toBe(5);
  });

  it("prefers observed times, then durations, then timestamps", () => {
    const worked = (...messages: AgentMessage[]) =>
      turns(build([user("u", 100), ...messages])).at(-1)?.workedDurationMs;
    expect(worked(timed("a", 200, 10), timed("b", 300, 50))).toBe(150);
    expect(worked(answer("a", "x", { durationMs: 10 }), answer("b", "x", { durationMs: 20 }))).toBe(30);
    expect(worked(answer("a", "x", { timestamp: 400 }))).toBe(300);
    expect(worked(answer("a", "x"))).toBeNull();
  });

  it("goes on after a completion and shows the whole time on the last part", () => {
    const rows = build([user("u"), timed("a", 200, 10), completion, timed("b", 300, 50)]);
    expect(turns(rows).map((turn) => turn.workedDurationMs)).toEqual([null, 150]);
  });
});

it("takes the context size from the latest answer that reported usage", () => {
  const usage = { input: 1, output: 1, totalTokens: 7 };
  expect(getContextTokens([answer("a", "x", { usage }), user("u")])).toBe(7);
  expect(
    getContextTokens([answer("a", "x", { usage }), answer("b", "x", { usage: { input: 1, output: 1 } })]),
  ).toBeUndefined();
});

describe("unchanged rows", () => {
  const messages = [user("u"), answer("a", [call("c")]), user("v"), answer("b", "hi")];
  const keptIds = (before: TranscriptRow[], next: AgentMessage[], input: Partial<TranscriptInput> = {}) =>
    build(next, { previousRows: before, ...input })
      .filter((row) => before.includes(row))
      .map((row) => row.id);

  it("are the same objects while the last answer grows", () => {
    const before = build(messages);
    expect(keptIds(before, messages)).toEqual(["u", "a", "v", "b"]);
    expect(keptIds(before, [...messages.slice(0, -1), answer("b", "hi there")])).toEqual(["u", "a", "v"]);
  });

  it("are built again when a call's result, execution, sub-agent or background command arrives, or the turn ends", () => {
    const before = build(messages, { isWorking: true });
    const run = { childSessionId: "s", parentCallId: "c", isComplete: false, state: "running" } as const;
    expect(keptIds(before, [...messages, result("c")], { isWorking: true })).toEqual(["u", "v", "b"]);
    expect(keptIds(before, messages, { isWorking: true, executions: { c: "running" } })).toEqual(["u", "v", "b"]);
    expect(keptIds(before, messages, { isWorking: true, subagentRuns: { s: run } })).toEqual(["u", "v", "b"]);
    const command = { status: "running" } as const;
    expect(keptIds(before, messages, { isWorking: true, backgroundCommands: { c: command } })).toEqual(["u", "v", "b"]);
    expect(keptIds(before, messages)).toEqual(["u", "a", "v"]);
  });
});
