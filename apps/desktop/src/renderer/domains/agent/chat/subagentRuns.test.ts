import { describe, expect, it } from "vitest";
import { type SubagentRuns, listRunningSubagents } from "./subagentRuns";
import type { AgentMessage } from "./types";

const call = (id: string): AgentMessage => ({
  id: `owner-${id}`,
  role: "assistant",
  content: [{ type: "toolCall", id, name: "Agent", arguments: { agent: "reader", prompt: "Read  it" } }],
});

const result: AgentMessage = { id: "result", role: "toolResult", toolName: "Agent", toolCallId: "call", content: "" };

const run = (childSessionId: string, overrides: Partial<SubagentRuns[string]> = {}): SubagentRuns => ({
  [childSessionId]: {
    childSessionId,
    agentId: `run-${childSessionId}`,
    agentName: "reader",
    title: "reader — Read it",
    summary: "Read it",
    isComplete: false,
    state: "running",
    ...overrides,
  },
});

const list = (messages: AgentMessage[], runs: SubagentRuns = {}, isBusy = true) =>
  listRunningSubagents(messages, runs, { isBusy });

describe("listRunningSubagents", () => {
  it("follows a call from its arrival to the end of its sub-agent", () => {
    expect(list([call("call")])).toEqual([
      { rowId: "call", agentName: "reader", title: "reader — Read it", promptSummary: "Read it", state: "preparing" },
    ]);
    expect(list([call("call")], run("a", { parentCallId: "call" }))).toEqual([
      {
        rowId: "a",
        agentId: "run-a",
        agentName: "reader",
        childSessionId: "a",
        title: "reader — Read it",
        promptSummary: "Read it",
        state: "running",
      },
    ]);
    expect(list([call("call")], run("a", { parentCallId: "call", state: "pending" }))).toMatchObject([
      { rowId: "a", state: "queued" },
    ]);
    expect(
      list([call("call"), result], run("a", { parentCallId: "call", isComplete: true, state: "succeeded" })),
    ).toEqual([]);
  });

  it("does not take a sub-agent started by a slash command for the one of a call", () => {
    expect(list([call("call")], run("slash"))).toMatchObject([
      { rowId: "slash", state: "running" },
      { rowId: "call", state: "preparing" },
    ]);
  });

  it("drops calls that returned, were interrupted or were followed by another message", () => {
    expect(list([call("call"), result])).toEqual([]);
    expect(list([call("call")], {}, false)).toEqual([]);
    expect(list([call("call"), { id: "u", role: "user", content: "go on" }])).toEqual([]);
    expect(list([call("call"), call("next")])).toMatchObject([{ rowId: "next" }]);
  });

  it("keeps running sub-agents listed when the session is idle", () => {
    expect(list([call("call")], run("a"), false)).toMatchObject([{ rowId: "a", state: "running" }]);
  });
});
