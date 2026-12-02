// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listChanges: vi.fn() }));

vi.mock("@renderer/rpc", async () => {
  const { mockDaemonCalls } = await import("@renderer/rpc/daemonCallMock.testUtils");
  return mockDaemonCalls({ "git.listChanges": mocks.listChanges });
});

import { useFileTreeGitChanges } from "./useFileTreeGitChanges";

describe("useFileTreeGitChanges", () => {
  it("does not request Git changes for a non-active workspace", () => {
    renderHook(() =>
      useFileTreeGitChanges({
        selectedWorkspaceId: "workspace-1",
        selectedWorkspaceWorktreePath: "/tmp/missing-worktree",
        gitStatusVersion: 0,
        isWorkspaceActive: false,
      }),
    );

    expect(mocks.listChanges).not.toHaveBeenCalled();
  });
});
