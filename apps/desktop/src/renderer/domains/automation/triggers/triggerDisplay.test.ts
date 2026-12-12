import { describe, expect, it } from "vitest";
import { eventPayloadRows } from "./eventPayload";
import { describeAction, triggerTypeLabel } from "./triggerDisplay";

// A translator that returns the key, with its options when it has any.
const t = ((key: string, options?: { name?: string }) => (options?.name ? `${key}:${options.name}` : key)) as never;

describe("triggerTypeLabel", () => {
  it("names the trigger, and an unknown one as unsupported", () => {
    expect(triggerTypeLabel({ source: "schedule", type: "schedule.due" }, t)).toBe("automation.trigger.schedule");
    expect(triggerTypeLabel({ source: "github", type: "github.ci.failed" }, t)).toBe(
      "automation.trigger.github · automation.trigger.githubEvent.ciFailed",
    );
    expect(triggerTypeLabel({ source: "github", type: "github.pr" }, t)).toBe(
      "automation.trigger.unsupported:github.pr",
    );
  });
});

describe("describeAction", () => {
  it("names the kind, and an unknown kind as unsupported", () => {
    expect(describeAction({ kind: "delegate" }, t)).toBe("automation.action.kind.delegate");
    expect(describeAction({ kind: "webhook" }, t)).toBe("automation.action.unsupported:webhook");
  });
});

describe("eventPayloadRows", () => {
  it("lists the plain values and leaves out ids, empty text and nested data", () => {
    expect(
      eventPayloadRows({ taskId: "t-1", taskKey: "YISHA-1", status: "done", title: "", count: 2, nested: {} }),
    ).toEqual([
      { key: "taskKey", value: "YISHA-1" },
      { key: "status", value: "done" },
      { key: "count", value: "2" },
    ]);
    expect(eventPayloadRows(null)).toEqual([]);
  });
});
