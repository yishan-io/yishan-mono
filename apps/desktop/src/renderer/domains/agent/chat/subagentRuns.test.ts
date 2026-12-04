import { describe, expect, it } from "vitest";
import { collectSubagentRuns, listRunningSubagents } from "./subagentRuns";
import type { AgentMessage } from "./types";

const lifecycle = (childSessionId: string, details: Record<string, unknown> = {}): AgentMessage => ({
  id: `${childSessionId}:${String(details.event ?? "started")}`,
  role: "custom",
  customType: "pi-subagent-child",
  content: "",
  details: { event: "started", agentId: "agent", agentName: "reader", childSessionId, ...details },
});

const result = (details: Record<string, unknown>): AgentMessage => ({
  id: "result",
  role: "toolResult",
  toolName: "Agent",
  toolCallId: "call",
  content: "",
  details,
});

describe("collectSubagentRuns", () => {
  it("assigns a run only to the call it names", () => {
    const runs = collectSubagentRuns([lifecycle("a", { parentToolCallId: "call" }), lifecycle("b")], null);
    expect(runs.a).toMatchObject({ parentCallId: "call", state: "running", isComplete: false });
    expect(runs.b?.parentCallId).toBeUndefined();
  });

  it.each([
    ["completed", "succeeded"],
    ["failed", "failed"],
    ["cancelled", "interrupted"],
    [undefined, "unknown"],
  ])("keeps a completion with status %s over a late start", (status, state) => {
    const runs = collectSubagentRuns([lifecycle("a", { event: "completed", status }), lifecycle("a")], null);
    expect(runs.a).toMatchObject({ state, isComplete: true });
  });

  it("completes a run by the result of its foreground call, also without lifecycle messages", () => {
    const foreground = result({ mode: "foreground", sessionId: "a", agentId: "x", status: "completed" });
    expect(collectSubagentRuns([foreground], null).a).toMatchObject({ parentCallId: "call", state: "succeeded" });
    expect(collectSubagentRuns([lifecycle("a"), foreground], null).a).toMatchObject({
      agentName: "reader",
      agentId: "x",
      isComplete: true,
    });
    expect(collectSubagentRuns([result({ mode: "background", sessionId: "a" })], null)).toEqual({});
  });

  it("interrupts unfinished runs that started before the session ended", () => {
    const runs = collectSubagentRuns(
      [
        lifecycle("old", { createdAt: new Date(100).toISOString() }),
        lifecycle("new", { createdAt: new Date(900).toISOString() }),
        lifecycle("undated"),
        lifecycle("done", { event: "completed", status: "completed" }),
      ],
      500,
    );
    expect(Object.values(runs).map((run) => [run.childSessionId, run.state])).toEqual([
      ["old", "interrupted"],
      ["new", "running"],
      ["undated", "interrupted"],
      ["done", "succeeded"],
    ]);
  });
});

describe("listRunningSubagents", () => {
  const call = (id: string, timestamp?: number): AgentMessage => ({
    id: `owner-${id}`,
    role: "assistant",
    timestamp,
    content: [{ type: "toolCall", id, name: "Agent", arguments: { agent: "reader", prompt: "Read  it" } }],
  });
  const list = (messages: AgentMessage[], endedAtMs: number | null = null, isBusy = true) =>
    listRunningSubagents(messages, collectSubagentRuns(messages, endedAtMs), { isBusy, endedAtMs });

  it("follows a call from its arrival to the end of its sub-agent", () => {
    const messages = [call("call")];
    expect(list(messages)).toEqual([
      { rowId: "call", agentName: "reader", title: "reader — Read it", promptSummary: "Read it", state: "preparing" },
    ]);
    messages.push(result({ mode: "background" }));
    expect(list(messages)).toMatchObject([{ rowId: "call", state: "queued" }]);
    messages.push(lifecycle("a", { parentToolCallId: "call", title: "reader — Read it" }));
    expect(list(messages)).toMatchObject([
      { rowId: "a", childSessionId: "a", promptSummary: "Read it", state: "running" },
    ]);
    messages.push(lifecycle("a", { parentToolCallId: "call", event: "completed", status: "completed" }));
    expect(list(messages)).toEqual([]);
  });

  it("does not take a sub-agent started by a slash command for the one of a call", () => {
    expect(list([call("call"), lifecycle("slash")])).toMatchObject([
      { rowId: "slash", promptSummary: "reader", title: "reader", state: "running" },
      { rowId: "call", state: "preparing" },
    ]);
  });

  it("drops calls that returned without starting a sub-agent in the background", () => {
    expect(list([call("call"), result({ mode: "foreground" })])).toEqual([]);
    expect(list([call("call"), { ...result({ mode: "background" }), isError: true }])).toEqual([]);
  });

  it("drops interrupted calls, but not those accepted in the background", () => {
    expect(list([call("call")], null, false)).toEqual([]);
    expect(list([call("call"), { id: "u", role: "user", content: "go on" }])).toEqual([]);
    expect(list([call("call"), call("next")])).toMatchObject([{ rowId: "next" }]);
    expect(list([call("call"), result({ mode: "background" })], null, false)).toMatchObject([{ state: "queued" }]);
  });

  it("drops calls made before the session ended", () => {
    expect(list([call("old", 100), call("new", 900)], 500)).toMatchObject([{ rowId: "new" }]);
  });
});
