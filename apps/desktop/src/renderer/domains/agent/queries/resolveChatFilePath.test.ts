// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveChatFilePath } from "./resolveChatFilePath";

const mocks = vi.hoisted(() => ({
  readFile: vi.fn(),
  searchFiles: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.read": mocks.readFile,
    "file.search": mocks.searchFiles,
  });
});

describe("fileCommands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolveChatFilePath returns the exact file when it exists", async () => {
    mocks.readFile.mockResolvedValueOnce({ content: "real content" });

    const result = await resolveChatFilePath({ workspaceId: "workspace-1", relativePath: "src/a.ts" });

    expect(result).toEqual({ status: "found", path: "src/a.ts", content: "real content" });
    expect(mocks.searchFiles).not.toHaveBeenCalled();
  });

  it("resolveChatFilePath finds a unique suffix match when the referenced path does not exist", async () => {
    mocks.readFile.mockRejectedValueOnce(new Error("no such file"));
    mocks.searchFiles.mockResolvedValueOnce([
      { path: "src/db/index.ts", score: 1, highlightedPathIndexes: [] },
      { path: "src/other/index.ts", score: 2, highlightedPathIndexes: [] },
    ]);
    mocks.readFile.mockResolvedValueOnce({ content: "db content" });

    const result = await resolveChatFilePath({ workspaceId: "workspace-1", relativePath: "db/index.ts" });

    expect(mocks.searchFiles).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      query: "db/index.ts",
      limit: 100,
      includeDirectories: false,
    });
    expect(result).toEqual({ status: "found", path: "src/db/index.ts", content: "db content" });
  });

  it("resolveChatFilePath reports not-found for ambiguous matches", async () => {
    mocks.readFile.mockRejectedValueOnce(new Error("no such file"));
    mocks.searchFiles.mockResolvedValueOnce([
      { path: "src/db/index.ts", score: 1, highlightedPathIndexes: [] },
      { path: "lib/db/index.ts", score: 2, highlightedPathIndexes: [] },
    ]);

    const result = await resolveChatFilePath({ workspaceId: "workspace-1", relativePath: "db/index.ts" });

    expect(result).toEqual({ status: "not-found" });
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
  });

  it("resolveChatFilePath reports unavailable on non-not-found read failures without searching", async () => {
    mocks.readFile.mockRejectedValueOnce(new Error("connection closed"));

    const result = await resolveChatFilePath({ workspaceId: "workspace-1", relativePath: "src/a.ts" });

    expect(result).toEqual({ status: "unavailable" });
    expect(mocks.searchFiles).not.toHaveBeenCalled();
  });

  it("resolveChatFilePath reports unavailable when the search fails", async () => {
    mocks.readFile.mockRejectedValueOnce(new Error("no such file"));
    mocks.searchFiles.mockRejectedValueOnce(new Error("connection closed"));

    const result = await resolveChatFilePath({ workspaceId: "workspace-1", relativePath: "db/index.ts" });

    expect(result).toEqual({ status: "unavailable" });
  });

  it("resolveChatFilePath reports unavailable when verifying the candidate fails", async () => {
    mocks.readFile.mockRejectedValueOnce(new Error("no such file"));
    mocks.searchFiles.mockResolvedValueOnce([{ path: "src/db/index.ts", score: 1, highlightedPathIndexes: [] }]);
    mocks.readFile.mockRejectedValueOnce(new Error("connection closed"));

    const result = await resolveChatFilePath({ workspaceId: "workspace-1", relativePath: "db/index.ts" });

    expect(result).toEqual({ status: "unavailable" });
  });
});
