// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listFiles: vi.fn(),
  createFile: vi.fn(),
  openFile: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.write": mocks.createFile,
  });
});

vi.mock("../../../queries/listFiles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../queries/listFiles")>()),
  listFiles: mocks.listFiles,
}));

vi.mock("../../file-tab/openFile", () => ({ openWorkspaceFile: mocks.openFile }));

import { createNewWhiteboard, resolveNextWhiteboardPath } from "./createWhiteboard";

describe("resolveNextWhiteboardPath", () => {
  it("returns whiteboard.excalidraw when nothing collides", () => {
    expect(resolveNextWhiteboardPath([])).toBe("whiteboard.excalidraw");
  });

  it("bumps to whiteboard-2.excalidraw when the base name is taken", () => {
    expect(resolveNextWhiteboardPath(["whiteboard.excalidraw"])).toBe("whiteboard-2.excalidraw");
  });

  it("skips taken numbered names and returns the lowest free one", () => {
    expect(
      resolveNextWhiteboardPath(["whiteboard.excalidraw", "whiteboard-2.excalidraw", "whiteboard-4.excalidraw"]),
    ).toBe("whiteboard-3.excalidraw");
  });

  it("ignores unrelated files", () => {
    expect(resolveNextWhiteboardPath(["readme.md", "src/main.ts", "whiteboard.txt"])).toBe("whiteboard.excalidraw");
  });
});

describe("createNewWhiteboard", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("creates a deduped whiteboard file and opens it as a file", async () => {
    mocks.listFiles.mockResolvedValueOnce({
      files: [{ path: "whiteboard.excalidraw" }, { path: "readme.md" }],
    });
    mocks.createFile.mockResolvedValueOnce(undefined);

    const createdPath = await createNewWhiteboard("workspace-1");

    expect(mocks.listFiles).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "", recursive: false });
    expect(mocks.createFile).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      path: "whiteboard-2.excalidraw",
      content: expect.stringContaining('"type":"excalidraw"'),
      isNew: true,
    });
    expect(mocks.openFile).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      path: "whiteboard-2.excalidraw",
      content: expect.stringContaining('"type":"excalidraw"'),
    });
    expect(createdPath).toBe("whiteboard-2.excalidraw");
  });

  it("uses whiteboard.excalidraw when the name is free", async () => {
    mocks.listFiles.mockResolvedValueOnce({ files: [{ path: "readme.md" }] });

    await createNewWhiteboard("workspace-1");

    expect(mocks.createFile).toHaveBeenCalledWith(expect.objectContaining({ path: "whiteboard.excalidraw" }));
    expect(mocks.openFile).toHaveBeenCalledWith(expect.objectContaining({ path: "whiteboard.excalidraw" }));
  });

  it("returns null and opens nothing when listing fails", async () => {
    mocks.listFiles.mockRejectedValueOnce(new Error("daemon offline"));

    const createdPath = await createNewWhiteboard("workspace-1");

    expect(createdPath).toBeNull();
    expect(mocks.createFile).not.toHaveBeenCalled();
    expect(mocks.openFile).not.toHaveBeenCalled();
  });
});
