// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seedWorkspaces } from "../../../workspace/queries/workspaceData.testUtils";
import { changeQueries } from "../../queries/changeQueries";
import { useChangeTotals } from "./WorkspaceChangeTotals";

const rpc = vi.hoisted(() => ({ "git.listChanges": vi.fn(), "git.branchDiffSummary": vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => rpc);
});

const NOTHING = { files: 0, additions: 0, deletions: 0 };
const modified = (path: string, additions: number, deletions: number) => ({
  path,
  kind: "modified",
  additions,
  deletions,
});

function renderTotals(workspace: Partial<WorkspaceRecord>) {
  seedWorkspaces([{ id: "w1", projectId: "p1", localPath: "/tmp/w1", sourceBranch: "", ...workspace }]);
  return renderHook(() => useChangeTotals("w1"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={rendererQueryClient}>{children}</QueryClientProvider>
    ),
  }).result;
}

beforeEach(() => {
  rpc["git.listChanges"].mockReset().mockResolvedValue({
    staged: [modified("a.ts", 1, 0)],
    unstaged: [modified("b.ts", 2, 1)],
    untracked: [],
  });
  rpc["git.branchDiffSummary"]
    .mockReset()
    .mockResolvedValue({ fileCount: 2, additions: 40, deletions: 10, files: ["a.ts", "c.ts"] });
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

describe("useChangeTotals", () => {
  it("counts the working tree alone without a source branch", async () => {
    const totals = renderTotals({});

    await waitFor(() => expect(totals.current).toEqual({ files: 2, additions: 3, deletions: 1 }));
    expect(rpc["git.branchDiffSummary"]).not.toHaveBeenCalled();
  });

  it("adds the branch's commits, counting a file changed in both once", async () => {
    const totals = renderTotals({ sourceBranch: "main" });

    await waitFor(() => expect(totals.current).toEqual({ files: 3, additions: 43, deletions: 11 }));
    expect(rpc["git.branchDiffSummary"]).toHaveBeenCalledWith({ workspaceId: "w1", targetBranch: "origin/main" });
  });

  it("keeps the numbers when a later read fails", async () => {
    const totals = renderTotals({ sourceBranch: "main" });
    await waitFor(() => expect(totals.current.files).toBe(3));

    rpc["git.branchDiffSummary"].mockRejectedValue(new Error("context deadline exceeded"));
    await rendererQueryClient.invalidateQueries({ queryKey: changeQueries.key("w1") });

    expect(rpc["git.branchDiffSummary"]).toHaveBeenCalledTimes(2);
    expect(totals.current).toEqual({ files: 3, additions: 43, deletions: 11 });
  });

  it.each([
    ["a folder project's workspace", { nonGit: true }],
    ["a broken workspace", { state: "error" as const }],
    ["a workspace without a checkout", { localPath: "" }],
  ])("does not ask git about %s", async (_name, workspace) => {
    const totals = renderTotals(workspace);
    await Promise.resolve();

    expect(totals.current).toEqual(NOTHING);
    expect(rpc["git.listChanges"]).not.toHaveBeenCalled();
  });
});
