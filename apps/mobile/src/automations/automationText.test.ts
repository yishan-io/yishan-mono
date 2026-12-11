import { describe, expect, it } from "vitest";

import { actionFields, actionText, triggerText } from "@/automations/automationText";
import { i18n } from "@/i18n/i18n";

const schedule = (cronExpression: string) => ({
  source: "schedule",
  type: "schedule.due",
  schedule: { cronExpression, timezone: "UTC", catchUp: "none" },
});

describe("triggerText", () => {
  it.each([
    ["0 * * * *", "Every hour"],
    ["0 9 * * *", "Daily at 09:00"],
    ["0 9 * * 1-5", "Weekdays at 09:00"],
    ["0 18 * * 3", "Weekly on Wednesday at 18:00"],
    ["*/15 * * * *", "Custom schedule (*/15 * * * *)"],
  ])("puts the schedule %s in words", (cron, text) => {
    expect(triggerText(schedule(cron), i18n.t)).toBe(text);
  });

  it("names a trigger this app does not know", () => {
    expect(triggerText({ source: "github", type: "github.pr" }, i18n.t)).toBe("Other trigger (github.pr)");
    expect(triggerText({ source: "github", type: "" }, i18n.t)).toBe("Other trigger (github)");
  });
});

describe("actionText", () => {
  it("names a known kind, and an unknown one as it came", () => {
    expect(actionText({ kind: "notify" }, i18n.t)).toBe("Notify me");
    expect(actionText({ kind: "call.webhook" }, i18n.t)).toBe("Other action (call.webhook)");
  });
});

describe("actionFields", () => {
  it("lists the settings that have a text", () => {
    expect(actionFields({ kind: "delegate", delegate: { agentKind: "ys", prompt: "Fix it", model: "" } })).toEqual([
      { key: "agent", text: "ys" },
      { key: "prompt", text: "Fix it" },
    ]);
    expect(actionFields({ kind: "notify", notify: { title: "Hi", message: "Done" } })).toEqual([
      { key: "notifyTitle", text: "Hi" },
      { key: "notifyMessage", text: "Done" },
    ]);
  });

  it("lists nothing for a kind this app does not know", () => {
    expect(actionFields({ kind: "webhook" })).toEqual([]);
  });
});
