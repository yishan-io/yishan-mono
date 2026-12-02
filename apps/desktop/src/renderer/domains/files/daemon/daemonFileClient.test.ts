import { describe, expect, it, vi } from "vitest";
import { listFiles, listFilesBatch } from "./daemonFileClient";

const mocks = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "file.list": mocks.list });
});

const directory = { path: "src", name: "src", isDir: true, isIgnored: false, size: 0, mode: 493, modifiedAt: "" };

describe("file listing freshness delivery", () => {
  it.each([true, false])("opts in and preserves freshness %s", async (isFresh) => {
    mocks.list.mockResolvedValue({ files: [directory], isFresh });
    const response = await listFiles({ workspaceId: "ws", includeFreshness: true });
    expect(mocks.list).toHaveBeenCalledWith({
      workspaceId: "ws",
      path: "",
      recursive: true,
      includeFreshness: true,
    });
    expect(response).toEqual({ files: [{ ...directory, path: "src/" }], isFresh });
  });

  it("keeps legacy requests and array parsing unchanged", async () => {
    mocks.list.mockResolvedValue({ files: [directory] });
    expect(await listFiles({ workspaceId: "ws" })).toEqual({
      files: [{ ...directory, path: "src/" }],
    });
    expect(mocks.list).toHaveBeenCalledWith({ workspaceId: "ws", path: "", recursive: true });
  });
});

it("accepts repeated serialized empty shallow snapshots", async () => {
  mocks.list.mockImplementation(async () => JSON.parse('{"files":[],"isFresh":true}'));
  for (let request = 0; request < 2; request++) {
    await expect(listFiles({ workspaceId: "ws", recursive: false, includeFreshness: true })).resolves.toEqual({
      files: [],
      isFresh: true,
    });
  }
});

it("reports a failing directory without failing the batch", async () => {
  mocks.list.mockImplementation(async ({ path }: { path: string }) => {
    if (path === "bad") throw new Error("denied");
    return { files: [directory], isFresh: true };
  });
  const { results } = await listFilesBatch({
    workspaceId: "ws",
    requests: [{ relativePath: "src" }, { relativePath: "bad" }],
  });

  expect(results[0]?.files).toHaveLength(1);
  expect(results[1]).toMatchObject({ request: { relativePath: "bad", recursive: false }, files: [], error: "denied" });
});
