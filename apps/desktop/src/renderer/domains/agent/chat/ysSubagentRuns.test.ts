import { describe, expect, it } from "vitest";
import { applySubagentEvent, toSubagentRuns } from "./ysSubagentRuns";

const started = {
  type: "subagent_started" as const,
  runId: "run-1",
  childSessionId: "child-1",
  role: "explore",
  background: true,
  status: "queued" as const,
  prompt: "find   the\nconfig",
  toolCallId: "call-1",
};

describe("applySubagentEvent", () => {
  it("follows a run from queued through running to its end", () => {
    const queued = applySubagentEvent(undefined, started, 10);
    const running = applySubagentEvent(queued, { ...started, status: "running" }, 20);
    const finished = applySubagentEvent(
      running,
      { type: "subagent_finished", runId: "run-1", childSessionId: "child-1", role: "explore", status: "completed" },
      30,
    );

    expect(queued).toMatchObject({ status: "queued", startedAt: 10, toolCallId: "call-1" });
    expect(running).toMatchObject({ status: "running", startedAt: 10 });
    expect(finished).toMatchObject({ status: "completed", startedAt: 10, finishedAt: 30, prompt: started.prompt });
  });

  it("keeps a run's end when its start arrives late", () => {
    const finished = applySubagentEvent(
      undefined,
      { type: "subagent_finished", runId: "run-1", childSessionId: "child-1", role: "explore", status: "cancelled" },
      30,
    );

    expect(applySubagentEvent(finished, { ...started, status: "running" }, 40).status).toBe("cancelled");
  });
});

describe("toSubagentRuns", () => {
  it("maps the daemon's runs to the transcript's runs by child session", () => {
    const run = { ...applySubagentEvent(undefined, started, 10) };

    expect(toSubagentRuns({ [run.runId]: run })).toEqual({
      "child-1": {
        childSessionId: "child-1",
        agentId: "run-1",
        agentName: "explore",
        parentCallId: "call-1",
        title: "explore — find the config",
        summary: "find the config",
        startedAtMs: 10,
        isComplete: false,
        state: "pending",
      },
    });
  });

  it.each([
    ["running", false, "running"],
    ["completed", true, "succeeded"],
    ["failed", true, "failed"],
    ["cancelled", true, "interrupted"],
  ])("maps %s", (status, isComplete, state) => {
    const run = { ...applySubagentEvent(undefined, started, 10), status };

    expect(toSubagentRuns({ [run.runId]: run })["child-1"]).toMatchObject({ isComplete, state });
  });
});
