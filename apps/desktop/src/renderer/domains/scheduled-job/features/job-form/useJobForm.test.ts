// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useJobForm } from "./useJobForm";

describe("useJobForm", () => {
  it("switches between custom and preset schedules while keeping next-run preview safe for invalid cron input", () => {
    const { result } = renderHook(() => useJobForm(undefined, ""));

    expect(result.current.draft.cronExpression).toBe("0 9 * * 1-5");
    expect(result.current.nextRunEstimate).not.toBeNull();

    act(() => result.current.update({ scheduleType: "custom", cronExpression: "bad cron" }));
    expect(result.current.nextRunEstimate).toBeNull();

    act(() => result.current.update({ scheduleType: "weekly" }));
    expect(result.current.draft.cronExpression).toBe("0 9 * * 1");

    act(() => result.current.update({ scheduleTime: "07:15" }));
    expect(result.current.draft.cronExpression).toBe("15 7 * * 1");
  });

  it("starts a new job on the Yishan agent with a five-minute timeout, and clears the model on an agent change", () => {
    const { result } = renderHook(() => useJobForm(undefined, ""));
    expect(result.current.draft.agentKind).toBe("ys");
    expect(result.current.timeoutMinutes).toBe(5);

    act(() => result.current.update({ model: "anthropic/claude" }));
    act(() => result.current.update({ agentKind: "pi" }));
    expect(result.current.draft.model).toBe("");

    act(() => result.current.update({ timeoutMinutes: "abc" }));
    expect(result.current.timeoutMinutes).toBeNull();
  });
});
