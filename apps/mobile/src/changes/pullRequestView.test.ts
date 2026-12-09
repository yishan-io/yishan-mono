import { describe, expect, it } from "vitest";

import { checksSummary, reviewSummary, sortChecks } from "./pullRequestView";

const check = (name: string, state: string) => ({ name, state });

describe("checksSummary", () => {
  it("leads with failures, then running checks, then passes", () => {
    expect(checksSummary([check("a", "SUCCESS"), check("b", "FAILURE")])).toEqual({
      text: "1 failed",
      kind: "failure",
    });
    expect(checksSummary([check("a", "SUCCESS"), check("b", "IN_PROGRESS")])).toEqual({
      text: "1 running",
      kind: "running",
    });
    expect(checksSummary([check("a", "SUCCESS"), check("b", "SKIPPED")])).toEqual({
      text: "1 / 1 passed",
      kind: "success",
    });
    expect(checksSummary([])).toBeNull();
  });
});

describe("sortChecks", () => {
  it("puts failed checks first", () => {
    const sorted = sortChecks([check("ok", "SUCCESS"), check("bad", "FAILURE"), check("wait", "QUEUED")]);
    expect(sorted.map((c) => c.name)).toEqual(["bad", "wait", "ok"]);
  });
});

describe("reviewSummary", () => {
  it("names the decision, open threads and conflicts", () => {
    expect(
      reviewSummary({
        number: 1,
        reviewDecision: "CHANGES_REQUESTED",
        unresolvedReviewThreads: 2,
        mergeable: "CONFLICTING",
      }),
    ).toBe("Changes requested · 2 unresolved threads · Has conflicts");
    expect(reviewSummary({ number: 1 })).toBe("");
  });
});
