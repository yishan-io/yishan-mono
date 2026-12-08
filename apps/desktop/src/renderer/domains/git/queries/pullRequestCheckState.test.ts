import { describe, expect, it } from "vitest";
import { checkStateKind, isFailingCheckState, isSettledCheckState } from "./pullRequestCheckState";

describe("checkStateKind", () => {
  it.each([
    ["SUCCESS", "success"],
    ["FAILURE", "failure"],
    ["TIMED_OUT", "failure"],
    ["CANCELLED", "failure"],
    ["ACTION_REQUIRED", "failure"],
    ["STARTUP_FAILURE", "failure"],
    ["ERROR", "failure"],
    ["SKIPPED", "skipped"],
    ["NEUTRAL", "skipped"],
    ["STALE", "skipped"],
    ["IN_PROGRESS", "running"],
    ["QUEUED", "waiting"],
    ["PENDING", "waiting"],
    ["WAITING", "waiting"],
    ["REQUESTED", "waiting"],
    ["EXPECTED", "waiting"],
    ["", "waiting"],
  ])("classifies %s as %s", (state, kind) => {
    expect(checkStateKind(state)).toBe(kind);
  });

  it("ignores case, as deployment states arrive lowercased", () => {
    expect(checkStateKind("in_progress")).toBe("running");
    expect(checkStateKind("error")).toBe("failure");
  });
});

describe("isFailingCheckState / isSettledCheckState", () => {
  it("counts skipped checks as settled but not failing", () => {
    expect(isFailingCheckState("SKIPPED")).toBe(false);
    expect(isSettledCheckState("SKIPPED")).toBe(true);
  });

  it("counts commit status errors as failing", () => {
    expect(isFailingCheckState("ERROR")).toBe(true);
    expect(isSettledCheckState("ERROR")).toBe(true);
  });

  it("leaves running and waiting checks unsettled", () => {
    expect(isSettledCheckState("IN_PROGRESS")).toBe(false);
    expect(isSettledCheckState("QUEUED")).toBe(false);
  });
});
