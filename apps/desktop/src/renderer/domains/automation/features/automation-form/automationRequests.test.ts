import { describe, expect, it } from "vitest";
import { makeAutomation } from "../../testing/automationFixtures.testUtils";
import { type AutomationDraft, initialDraft, triggerChange } from "./automationDraft";
import { toCreateParams, toUpdateParams } from "./automationRequests";
import { actionProblem, isDraftComplete } from "./automationValidation";

const draftOf = (patch: Partial<AutomationDraft>): AutomationDraft => ({
  ...initialDraft(undefined, "project-1"),
  name: "Rule",
  ...patch,
});

describe("toCreateParams", () => {
  it("sends the schedule, and a delegate action with the branch", () => {
    const draft = draftOf({
      cronExpression: "0 9 * * 1",
      actionKind: "delegate",
      prompt: " Upgrade the deps ",
      agentKind: "claude",
      sourceBranch: " ",
    });

    expect(toCreateParams(draft, "project-1", "node-1", 5)).toEqual({
      projectId: "project-1",
      nodeId: "node-1",
      name: "Rule",
      trigger: { source: "schedule", schedule: { cronExpression: "0 9 * * 1", timezone: "UTC", catchUp: "none" } },
      action: {
        kind: "delegate",
        delegate: { agentKind: "claude", prompt: "Upgrade the deps", model: undefined, sourceBranch: undefined },
      },
    });
  });

  it("sends a webhook trigger with its webhooks, once one is chosen", () => {
    const schedule = draftOf({ prompt: "Read the failure" });
    const draft = { ...schedule, ...triggerChange(schedule, { source: "webhook", type: "webhook.received" }) };

    expect(isDraftComplete(draft, "p")).toBe(false);
    expect(isDraftComplete({ ...draft, hookIds: ["hook-1"] }, "p")).toBe(true);
    // An event from outside cannot start an agent in the project's checkout, so the action became a delegate.
    expect(toCreateParams({ ...draft, hookIds: ["hook-1"] }, "p", "n", 5)).toMatchObject({
      trigger: { source: "webhook", filters: { hookIds: ["hook-1"], eventTypes: [] } },
      action: { kind: "delegate" },
    });
  });

  it("sends a GitHub trigger with the filters its event can have", () => {
    const filled = { labels: ["bug"], branches: ["main"], senders: ["octo"], prompt: "Fix it" };
    const start = draftOf(filled);
    const draft = { ...start, ...triggerChange(start, { source: "github", type: "github.pr.opened" }) };

    expect(isDraftComplete(draft, "p")).toBe(true);
    expect(toCreateParams(draft, "p", "n", 5)).toMatchObject({
      trigger: { source: "github", type: "github.pr.opened", filters: { labels: ["bug"], senders: ["octo"] } },
      action: { kind: "delegate" },
    });
    expect(toCreateParams({ ...draft, triggerType: "github.ci.failed" }, "p", "n", 5)?.trigger).toEqual({
      source: "github",
      type: "github.ci.failed",
      filters: { branches: ["main"], senders: ["octo"] },
    });
  });

  it("sends nothing for a trigger or action this app does not know", () => {
    expect(toCreateParams(draftOf({ triggerSource: "github", triggerType: "github.pr" }), "p", "n", 5)).toBeNull();
  });
});

describe("toUpdateParams", () => {
  const saved = makeAutomation();
  const initial = initialDraft(saved, "project-1");

  it("sends the name alone when the trigger and the action are as saved", () => {
    expect(toUpdateParams({ ...initial, name: "Renamed" }, initial, 5)).toEqual({ name: "Renamed" });
  });

  it("sends the changed trigger whole, and an agent run as a patch that clears an empty model", () => {
    const draft = { ...initial, cronExpression: "0 6 * * *", prompt: "New", model: "" };
    expect(toUpdateParams(draft, initial, 5)).toEqual({
      name: "Nightly digest",
      trigger: { source: "schedule", schedule: { cronExpression: "0 6 * * *", timezone: "UTC", catchUp: "none" } },
      action: { kind: "agent_run", agentRun: { agentKind: "ys", prompt: "New", model: null, timeoutSeconds: 300 } },
    });
  });

  it("keeps a trigger and an action this app does not know when only the name changes", () => {
    const unknown = makeAutomation({
      trigger: { source: "github", type: "github.pr" },
      action: { kind: "webhook" },
    });
    const start = initialDraft(unknown, "project-1");
    expect(toUpdateParams({ ...start, name: "Renamed" }, start, 5)).toEqual({ name: "Renamed" });
    expect(isDraftComplete({ ...start, name: "Renamed" }, "project-1")).toBe(true);
  });

  it("renames an automation of a revoked webhook without sending its trigger, which the daemon would refuse", () => {
    const start = initialDraft(
      makeAutomation({
        trigger: { source: "webhook", type: "webhook.received", filters: { hookIds: ["revoked"] } },
        action: { kind: "delegate", delegate: { agentKind: "ys", prompt: "Look", sourceBranch: "main" } },
      }),
      "p",
    );
    expect(toUpdateParams({ ...start, name: "Renamed" }, start, 5)).toEqual({ name: "Renamed" });
  });
});

describe("actionProblem", () => {
  it("needs a prompt for an agent run or a delegate, and a delegated agent must be ys or claude", () => {
    expect(actionProblem(draftOf({ actionKind: "delegate" }))).toBe("automation.form.problem.prompt");
    expect(actionProblem(draftOf({ actionKind: "delegate", prompt: "x", agentKind: "opencode" }))).toBe(
      "automation.form.problem.delegateAgent",
    );
    expect(actionProblem(draftOf({ actionKind: "agent_run", prompt: "x", timeoutMinutes: "0" }))).not.toBeNull();
    expect(actionProblem(draftOf({ actionKind: "agent_run", prompt: "x" }))).toBeNull();
  });
});
