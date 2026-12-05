// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentMessage } from "../../../chat/types";
import { ToolCardFixture as AgentToolCallCard, buildCallCard } from "./__tests__/toolCardFixtures";
import { parseScheduledJobCall } from "./scheduledJob";

afterEach(() => {
  cleanup();
});

const summary = () => within(screen.getByTestId("scheduled-job-tool-summary"));

function call(name: string, args: Record<string, unknown>) {
  return { type: "toolCall", id: `call-${name}`, name, arguments: args } as const;
}

function result(name: string, details: Record<string, unknown>, content = "{}") {
  return { id: `result-${name}`, role: "toolResult", toolName: name, content, details } as unknown as AgentMessage;
}

describe("AgentToolCallCard — scheduled job tools", () => {
  it("renders every scheduled_job_* call with the scheduled job card", () => {
    for (const name of ["list", "create", "update", "delete", "run", "runs"]) {
      expect(buildCallCard(`scheduled_job_${name}`).renderer).toEqual({ kind: "scheduledJob" });
    }
  });

  it("shows a created job with its schedule", () => {
    render(
      <AgentToolCallCard
        toolCall={call("scheduled_job_create", {
          name: "Morning digest",
          prompt: "Summarize yesterday's commits",
          cronExpression: "0 9 * * MON-FRI",
        })}
        result={result("scheduled_job_create", { jobId: "j1", jobName: "Morning digest" })}
      />,
    );

    expect(summary().getByText("Morning digest")).toBeTruthy();
    expect(summary().getByText("0 9 * * MON-FRI")).toBeTruthy();
    expect(summary().getByText("create")).toBeTruthy();
  });

  it("names a job by its name from the result rather than its id", () => {
    render(
      <AgentToolCallCard
        toolCall={call("scheduled_job_run", { jobId: "0190-uuid" })}
        result={result("scheduled_job_run", { jobId: "0190-uuid", jobName: "Nightly check", runId: "r1" })}
      />,
    );

    expect(summary().getByText("Nightly check")).toBeTruthy();
    expect(summary().getByText("run now")).toBeTruthy();
  });

  it("counts listed jobs once the result arrives", () => {
    render(<AgentToolCallCard toolCall={call("scheduled_job_list", {})} />);
    // A call with nothing to expand has no summary test id.
    expect(screen.getByText("List scheduled jobs")).toBeTruthy();
    cleanup();

    render(
      <AgentToolCallCard
        toolCall={call("scheduled_job_list", {})}
        result={result("scheduled_job_list", { count: 2 })}
      />,
    );
    expect(summary().getByText("2 scheduled jobs")).toBeTruthy();
  });

  it("shows the latest run's status", () => {
    render(
      <AgentToolCallCard
        toolCall={call("scheduled_job_runs", { jobId: "j1" })}
        result={result("scheduled_job_runs", { jobName: "Digest", count: 3, latestStatus: "failed" })}
      />,
    );

    expect(summary().getByText("3 runs")).toBeTruthy();
    expect(summary().getByText("failed")).toBeTruthy();
  });
});

describe("parseScheduledJobCall", () => {
  it("calls a status change pause or resume", () => {
    expect(parseScheduledJobCall("scheduled_job_update", { jobId: "j1", status: "paused" }, null).badges).toEqual([
      { label: "pause", color: "warning.main" },
    ]);
    expect(parseScheduledJobCall("scheduled_job_update", { jobId: "j1", status: "active" }, null).badges).toEqual([
      { label: "resume", color: "warning.main" },
    ]);
  });

  it("ignores the details of a failed call and shortens a long prompt", () => {
    const parsed = parseScheduledJobCall(
      "scheduled_job_create",
      { name: "Digest", prompt: "x".repeat(300), timeoutSeconds: 600 },
      { text: "boom", details: { jobName: "Other" }, isError: true },
    );

    expect(parsed.label).toBe("Digest");
    expect(parsed.args).toEqual([
      ["name", "Digest"],
      ["timeoutSeconds", "600"],
      ["prompt", `${"x".repeat(200)}…`],
    ]);
  });
});
