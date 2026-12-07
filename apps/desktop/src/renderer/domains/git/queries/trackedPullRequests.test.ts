import type { TrackedPullRequest, WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { describe, expect, it } from "vitest";
import {
  needsAction,
  pullRequestAttention,
  pullRequestNews,
  registeredPullRequests,
  untrackedHistory,
} from "./trackedPullRequests";

const open = (fields: Partial<WorkspacePullRequest> = {}): WorkspacePullRequest => ({
  number: 1,
  nameWithOwner: "acme/app",
  githubState: "OPEN",
  ...fields,
});

describe("pullRequestAttention", () => {
  it("puts what the author must fix first", () => {
    const failing = open({ checks: [{ name: "test", state: "FAILURE" }], reviewDecision: "CHANGES_REQUESTED" });
    expect(pullRequestAttention(failing)).toBe("checks-failed");
    expect(pullRequestAttention(open({ reviewDecision: "CHANGES_REQUESTED" }))).toBe("changes-requested");
    expect(pullRequestAttention(open({ mergeable: "CONFLICTING" }))).toBe("conflict");
    expect(needsAction(open({ mergeable: "CONFLICTING" }))).toBe(true);
  });

  it("reports waiting states that need no action", () => {
    expect(pullRequestAttention(open({ unresolvedReviewThreads: 2 }))).toBe("unresolved-threads");
    expect(pullRequestAttention(open({ checks: [{ name: "test", state: "IN_PROGRESS" }] }))).toBe("checks-running");
    expect(pullRequestAttention(open({ reviewDecision: "APPROVED", checks: [{ name: "t", state: "SUCCESS" }] }))).toBe(
      "ready",
    );
    expect(pullRequestAttention(open({ isDraft: true }))).toBe("draft");
    expect(pullRequestAttention(open())).toBe("in-review");
    expect(needsAction(open({ checks: [{ name: "test", state: "PENDING" }] }))).toBe(false);
  });

  it("ignores checks of finished pull requests", () => {
    const merged = open({ complete: true, checks: [{ name: "test", state: "FAILURE" }] });
    expect(pullRequestAttention(merged)).toBe("merged");
    expect(needsAction(merged)).toBe(false);
  });
});

describe("registeredPullRequests", () => {
  it("leaves out the branch's pull request, matched by repository and number", () => {
    const tracked: TrackedPullRequest[] = [
      { pullRequest: open({ number: 1 }), source: "branch" },
      { pullRequest: open({ number: 1, nameWithOwner: "acme/other" }), source: "agent" },
      { pullRequest: open({ number: 2 }), source: "user" },
    ];
    const others = registeredPullRequests(tracked, open({ number: 1, nameWithOwner: "ACME/app" }));
    expect(others.map((entry) => `${entry.pullRequest.nameWithOwner}#${entry.pullRequest.number}`)).toEqual([
      "acme/other#1",
      "acme/app#2",
    ]);
  });
});

describe("pullRequestNews", () => {
  it("reports what the user should hear about, once", () => {
    expect(pullRequestNews(undefined, "checks-failed")).toBeNull();
    expect(pullRequestNews("checks-running", "checks-failed")).toBe("checks-failed");
    expect(pullRequestNews("checks-failed", "checks-failed")).toBeNull();
    expect(pullRequestNews("checks-running", "in-review")).toBe("checks-passed");
    expect(pullRequestNews("in-review", "ready")).toBe("ready");
    expect(pullRequestNews("ready", "merged")).toBe("merged");
    expect(pullRequestNews("in-review", "checks-running")).toBeNull();
    expect(pullRequestNews("conflict", "in-review")).toBeNull();
  });
});

describe("untrackedHistory", () => {
  it("leaves out recorded pull requests still tracked, by repository and number", () => {
    const row = (prId: string, nameWithOwner: string) =>
      ({ id: `${nameWithOwner}#${prId}`, prId, nameWithOwner, state: "open" }) as never;
    const history = [row("1", "acme/app"), row("1", "acme/other"), row("2", "acme/app")];

    const past = untrackedHistory(history, [open({ number: 1, nameWithOwner: "ACME/app" })]);
    expect(past.map((entry: { id: string }) => entry.id)).toEqual(["acme/other#1", "acme/app#2"]);
  });
});
