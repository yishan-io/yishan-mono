// @vitest-environment jsdom
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import { livePrStatus } from "@yishan-io/core/git";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pullRequestQueries } from "./pullRequestQueries";

const rpc = vi.hoisted(() => ({
  "workspace.listPullRequests": vi.fn(),
}));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => rpc);
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("pullRequestQueries.history", () => {
  it("lists recorded pull requests, parsing their metadata", async () => {
    const row = {
      workspaceId: "workspace-1",
      title: null,
      url: null,
      branch: null,
      baseBranch: null,
      detectedAt: "2026-07-03T00:00:00Z",
      resolvedAt: null,
    };
    rpc["workspace.listPullRequests"].mockResolvedValue({
      pullRequests: [
        { ...row, id: "pr-row-1", prId: "42", state: "merged", metadata: '{"number":42,"isDraft":true}' },
        { ...row, id: "pr-row-2", prId: "43", state: "open", metadata: null },
      ],
    });

    const records = await rendererQueryClient.fetchQuery(pullRequestQueries.history("workspace-1"));

    expect(rpc["workspace.listPullRequests"]).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    expect(records).toEqual([
      { ...row, id: "pr-row-1", prId: "42", state: "merged", metadata: { number: 42, isDraft: true } },
      { ...row, id: "pr-row-2", prId: "43", state: "open", metadata: null },
    ]);
  });
});

function buildPr(overrides: Partial<WorkspacePullRequest> = {}): WorkspacePullRequest {
  return {
    id: "pr-1",
    title: "Fix everything",
    url: "https://github.com/yishan-io/yishan-mono/pull/1",
    branch: "feature/x",
    baseBranch: "main",
    state: "open",
    status: "open",
    isDraft: false,
    complete: false,
    ...overrides,
  } as WorkspacePullRequest;
}

describe("livePrStatus", () => {
  it("returns merged for completed or merged pull requests", () => {
    expect(livePrStatus(buildPr({ complete: true }))).toBe("merged");
    expect(livePrStatus(buildPr({ status: "merged" }))).toBe("merged");
    expect(livePrStatus(buildPr({ status: "MERGED" }))).toBe("merged");
  });

  it("returns draft for draft or draft-status pull requests", () => {
    expect(livePrStatus(buildPr({ isDraft: true }))).toBe("draft");
    expect(livePrStatus(buildPr({ status: "draft" }))).toBe("draft");
  });

  it("returns closed for closed pull requests", () => {
    expect(livePrStatus(buildPr({ status: "closed" }))).toBe("closed");
  });

  it("returns approved for approved review decisions", () => {
    expect(livePrStatus(buildPr({ reviewDecision: "approved" }))).toBe("approved");
    expect(livePrStatus(buildPr({ reviewDecision: "APPROVED" }))).toBe("approved");
  });

  it("returns open by default", () => {
    expect(livePrStatus(buildPr())).toBe("open");
    expect(livePrStatus(buildPr({ status: "", reviewDecision: "" }))).toBe("open");
  });

  it("gives merged precedence over draft and closed", () => {
    expect(livePrStatus(buildPr({ complete: true, isDraft: true, status: "closed" }))).toBe("merged");
  });

  it("gives draft precedence over closed", () => {
    expect(livePrStatus(buildPr({ isDraft: true, status: "closed" }))).toBe("draft");
  });
});
