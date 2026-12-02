// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { getDefaultWorktreeLocation } from "./projectDaemonClient";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
}));

vi.mock("@renderer/rpc", () => ({
  request: mocks.request,
}));

describe("project daemon client", () => {
  it("reads the default worktree location from the daemon app settings", async () => {
    mocks.request.mockResolvedValueOnce({ worktreePath: "/tmp/worktrees" });
    const result = await getDefaultWorktreeLocation();

    expect(mocks.request).toHaveBeenCalledWith("app.getDefaultWorktreeLocation", {});
    expect(result).toBe("/tmp/worktrees");
  });
});
