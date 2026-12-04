import { describe, expect, it } from "vitest";
import type { AgentMessage } from "../agentChatTypes";
import { collectSubagentRuns } from "./subagentRuns";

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
