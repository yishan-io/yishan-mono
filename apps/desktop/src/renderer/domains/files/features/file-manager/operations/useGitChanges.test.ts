// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listChanges: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "git.listChanges": mocks.listChanges });
});

import { useGitChanges } from "./useGitChanges";

describe("useGitChanges", () => {
  it("does not request Git changes for a non-active workspace", () => {
    renderHook(() =>
      useGitChanges({
        selectedWorkspaceId: "workspace-1",
        selectedWorkspaceWorktreePath: "/tmp/missing-worktree",
        gitStatusVersion: 0,
        isWorkspaceActive: false,
      }),
    );

    expect(mocks.listChanges).not.toHaveBeenCalled();
  });
});
