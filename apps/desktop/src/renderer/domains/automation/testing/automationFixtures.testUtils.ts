import type { Automation, AutomationEvent, AutomationRun } from "@yishan-io/core/daemon/generated";

/** A schedule automation that runs the Yishan agent; `overrides` replace top-level fields. */
export function makeAutomation(overrides: Partial<Automation> = {}): Automation {
  return {
    id: "a-1",
    projectId: "project-1",
    nodeId: "node-1",
    name: "Nightly digest",
    status: "active",
    trigger: {
      source: "schedule",
      type: "schedule.due",
      schedule: { cronExpression: "0 0 * * *", timezone: "UTC", catchUp: "none" },
    },
    action: {
      kind: "agent_run",
      agentRun: { agentKind: "ys", prompt: "Send digest", model: null, command: null, timeoutSeconds: 300 },
    },
    nextFireAt: "2026-07-23T00:00:00.000Z",
    lastFiredAt: null,
    lastRun: null,
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

/** An event; `overrides` replace its fields. */
export function makeEvent(overrides: Partial<AutomationEvent> = {}): AutomationEvent {
  return {
    id: "e-1",
    source: "schedule",
    type: "schedule.due",
    subject: "a-1",
    occurredAt: "2026-07-22T00:00:00.000Z",
    payload: {},
    replayOf: null,
    ...overrides,
  };
}

/** A finished, succeeded run of `makeAutomation()`; `overrides` replace its fields. */
export function makeRun(overrides: Partial<AutomationRun> = {}): AutomationRun {
  return {
    id: "run-1",
    automationId: "a-1",
    projectId: "project-1",
    nodeId: "node-1",
    status: "succeeded",
    skipReason: null,
    event: makeEvent(),
    prompt: "Send digest",
    startedAt: "2026-07-22T00:00:01.000Z",
    finishedAt: "2026-07-22T00:01:00.000Z",
    responseBody: "done",
    errorCode: null,
    errorMessage: null,
    sessionId: null,
    workspaceId: null,
    agentKind: "ys",
    createdAt: "2026-07-22T00:00:00.000Z",
    ...overrides,
  };
}
