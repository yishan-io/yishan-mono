import { describe, expect, it } from "vitest";

import { describeSchedule } from "./describeSchedule";

describe("describeSchedule", () => {
  it.each([
    ["0 * * * *", { kind: "hourly" }],
    ["15 * * * *", { kind: "hourly" }],
    ["5 9 * * *", { kind: "daily", time: "09:05" }],
    ["0 9 * * 1-5", { kind: "weekdays", time: "09:00" }],
    ["0 18 * * 3", { kind: "weekly", weekday: "wednesday", time: "18:00" }],
    ["0 18 * * 0", { kind: "weekly", weekday: "sunday", time: "18:00" }],
    ["0 18 * * 7", { kind: "weekly", weekday: "sunday", time: "18:00" }],
  ])("describes %s", (cron, description) => {
    expect(describeSchedule(cron)).toEqual(description);
  });

  it.each([
    "",
    "custom",
    "*/15 * * * *",
    "0 */2 * * *",
    "0 9,17 * * *",
    "0 * * * 1-5",
    "0 9 1 * *",
    "0 9 * 6 *",
    "0 9 * * 1,3",
  ])("calls %j custom", (cron) => {
    expect(describeSchedule(cron)).toEqual({ kind: "custom" });
  });
});
