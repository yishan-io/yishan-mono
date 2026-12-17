import { afterEach, describe, expect, it, vi } from "vitest";
import { getRangeWeekKeys } from "./overviewChartAxis";

describe("getRangeWeekKeys", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists the Monday of every UTC week the range touches, oldest first", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z")); // a Friday

    expect(getRangeWeekKeys("30d")).toEqual([
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
  });
});
