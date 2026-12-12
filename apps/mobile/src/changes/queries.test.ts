import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CommitDiffUnavailableError } from "@/changes/errors";
import { fileDiffQueryOptions } from "@/changes/queries";

const daemon = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/connection/connectionActions", () => ({ getDaemonClient: () => daemon }));

const forbidden = Object.assign(new Error("method not available remotely"), { code: -32007 });
const read = (source: Parameters<typeof fileDiffQueryOptions>[3]) =>
  new QueryClient().fetchQuery(fileDiffQueryOptions("node", "workspace", "a.ts", source));

describe("fileDiffQueryOptions", () => {
  beforeEach(() => {
    daemon.call.mockReset();
  });

  it("reads the file's diff in the given commit", async () => {
    daemon.call.mockResolvedValue({ oldContent: "a", newContent: "b" });
    await expect(read({ kind: "commit", commitHash: "abc123" })).resolves.toEqual({ oldContent: "a", newContent: "b" });
    expect(daemon.call).toHaveBeenCalledWith("git.commitDiff", {
      workspaceId: "workspace",
      commitHash: "abc123",
      path: "a.ts",
    });
  });

  it("asks for an update, without trying again, when an older daemon refuses a commit's diff", async () => {
    daemon.call.mockRejectedValue(forbidden);
    await expect(read({ kind: "commit", commitHash: "abc123" })).rejects.toBeInstanceOf(CommitDiffUnavailableError);
    expect(daemon.call).toHaveBeenCalledTimes(1);
  });
});
