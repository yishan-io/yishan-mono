// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listWorkspacePullRequests } from "./workspacePullRequests";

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

describe("listWorkspacePullRequests", () => {
  it("lists recorded pull requests, parsing their metadata", async () => {
    const row = {
      workspaceId: "workspace-1",
      organizationId: "org-1",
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

    const records = await listWorkspacePullRequests("workspace-1");

    expect(rpc["workspace.listPullRequests"]).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    expect(records).toEqual([
      { ...row, id: "pr-row-1", prId: "42", state: "merged", metadata: { number: 42, isDraft: true } },
      { ...row, id: "pr-row-2", prId: "43", state: "open", metadata: null },
    ]);
  });
});
