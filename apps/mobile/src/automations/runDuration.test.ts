import { describe, expect, it } from "vitest";

import { runDuration } from "@/automations/runDuration";

describe("runDuration", () => {
  it("tells how long a finished run took", () => {
    expect(runDuration({ startedAt: "2026-12-12T09:00:00Z", finishedAt: "2026-12-12T09:01:05Z" })).toBe("1m 5s");
  });

  it("tells nothing for a run that did not start, has not ended, or has no readable time", () => {
    expect(runDuration({ startedAt: null, finishedAt: "2026-12-12T09:00:00Z" })).toBeNull();
    expect(runDuration({ startedAt: "2026-12-12T09:00:00Z", finishedAt: null })).toBeNull();
    expect(runDuration({ startedAt: "soon", finishedAt: "later" })).toBeNull();
  });
});
