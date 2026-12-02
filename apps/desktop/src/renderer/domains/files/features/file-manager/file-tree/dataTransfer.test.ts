import { describe, expect, it, vi } from "vitest";
import {
  FILETREE_DRAG_MIME,
  resolveInternalFileTreeDragEntries,
  resolveInternalFileTreeDragPaths,
} from "./dataTransfer";

function createDataTransfer(payload: string): DataTransfer {
  return {
    getData: (type: string) => (type === FILETREE_DRAG_MIME ? payload : ""),
  } as DataTransfer;
}

describe("resolveInternalFileTreeDragPaths", () => {
  it("resolves symlinked drag paths through the host bridge", async () => {
    const resolveRealPath = vi.fn().mockResolvedValue({ path: "/repo/marketing" });
    vi.stubGlobal("window", {
      __YISHAN__: {
        host: {
          files: {
            realPath: resolveRealPath,
          },
        },
      },
    });

    await expect(
      resolveInternalFileTreeDragPaths(
        createDataTransfer(JSON.stringify([{ path: "/repo/.my-context/marketing", isDirectory: true }])),
      ),
    ).resolves.toEqual(["/repo/marketing"]);

    expect(resolveRealPath).toHaveBeenCalledWith("/repo/.my-context/marketing");
  });

  it("falls back to the original path when canonicalization fails", async () => {
    const resolveRealPath = vi.fn().mockRejectedValue(new Error("boom"));
    vi.stubGlobal("window", {
      __YISHAN__: {
        host: {
          files: {
            realPath: resolveRealPath,
          },
        },
      },
    });

    await expect(
      resolveInternalFileTreeDragPaths(
        createDataTransfer(JSON.stringify([{ path: "/repo/.my-context/marketing", isDirectory: true }])),
      ),
    ).resolves.toEqual(["/repo/.my-context/marketing"]);
  });
});

describe("resolveInternalFileTreeDragEntries", () => {
  it("preserves isDirectory from the new { path, isDirectory } payload format", async () => {
    vi.stubGlobal("window", { __YISHAN__: undefined });

    const payload = JSON.stringify([{ path: "/repo/src", isDirectory: true }]);
    await expect(resolveInternalFileTreeDragEntries(createDataTransfer(payload))).resolves.toEqual([
      { path: "/repo/src", isDirectory: true },
    ]);
  });
});
