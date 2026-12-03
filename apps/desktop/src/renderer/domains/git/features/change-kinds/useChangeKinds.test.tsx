// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { seedWorkspaces } from "../../../workspace/queries/workspaceData.testUtils";
import { useChangeKinds } from "./useChangeKinds";

const rpc = vi.hoisted(() => ({ "git.listChanges": vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => rpc);
});

const file = (path: string, kind: string) => ({ path, kind, additions: 1, deletions: 0 });

function renderKinds(workspace: Partial<WorkspaceRecord>) {
  seedWorkspaces([{ id: "w1", projectId: "p1", localPath: "/tmp/w1", ...workspace }]);
  return renderHook(() => useChangeKinds("w1"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={rendererQueryClient}>{children}</QueryClientProvider>
    ),
  }).result;
}

beforeEach(() => {
  rpc["git.listChanges"].mockReset().mockResolvedValue({
    staged: [file("a.ts", "added")],
    unstaged: [file("a.ts", "modified"), file("b.ts", "modified")],
    untracked: [file("c.ts", "untracked")],
  });
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

it("tells how each changed file changed", async () => {
  const kinds = renderKinds({});

  await waitFor(() => expect(kinds.current).toEqual({ "a.ts": "added", "b.ts": "modified", "c.ts": "added" }));
});

it("does not ask git about a broken workspace", async () => {
  const kinds = renderKinds({ state: "error" });
  await Promise.resolve();

  expect(kinds.current).toEqual({});
  expect(rpc["git.listChanges"]).not.toHaveBeenCalled();
});
