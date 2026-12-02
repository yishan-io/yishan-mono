import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authorName: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "git.authorName": mocks.authorName });
});

import { getGitAuthorName } from "./gitAuthorName";

describe("getGitAuthorName", () => {
  beforeEach(() => {
    mocks.authorName.mockReset();
  });

  it("caches the author name per workspace", async () => {
    mocks.authorName.mockResolvedValue("Alice Chen");

    await getGitAuthorName("workspace-1");
    await getGitAuthorName("workspace-1");

    expect(mocks.authorName).toHaveBeenCalledTimes(1);
    expect(mocks.authorName).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
  });

  it("asks again when git has no author name", async () => {
    mocks.authorName.mockResolvedValueOnce(null).mockResolvedValueOnce("Alice Chen");

    await expect(getGitAuthorName("workspace-null-author")).resolves.toBeNull();
    await expect(getGitAuthorName("workspace-null-author")).resolves.toBe("Alice Chen");
    expect(mocks.authorName).toHaveBeenCalledTimes(2);
  });
});
