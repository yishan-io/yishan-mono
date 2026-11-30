import type { WorkbenchTab } from "@renderer/domains/workbench";
import { describe, expect, it } from "vitest";
import {
  isDeletedPathDirectory,
  resolveDiffTabIdsToCloseAfterDelete,
} from "../../../domains/files/features/file-manager/rightPaneDelete";

describe("isDeletedPathDirectory", () => {
  it("returns true for folder paths", () => {
    expect(isDeletedPathDirectory(["src/", "src/a.ts", "README.md"], "src")).toBe(true);
  });

  it("returns false for file paths", () => {
    expect(isDeletedPathDirectory(["src/", "src/a.ts", "README.md"], "README.md")).toBe(false);
  });
});

describe("resolveDiffTabIdsToCloseAfterDelete", () => {
  const tabs: WorkbenchTab[] = [
    {
      id: "file-src-a",
      workspaceId: "workspace-1",
      title: "a.ts",
      pinned: false,
      kind: "file",
      data: {},
    },
    {
      id: "diff-src-b",
      workspaceId: "workspace-1",
      title: "b.ts",
      pinned: false,
      kind: "diff",
      data: {
        path: "src/nested/b.ts",
        isTemporary: false,
      },
    },
    {
      id: "file-readme",
      workspaceId: "workspace-1",
      title: "README.md",
      pinned: false,
      kind: "file",
      data: {},
    },
    {
      id: "file-other-workspace",
      workspaceId: "workspace-2",
      title: "a.ts",
      pinned: false,
      kind: "file",
      data: {},
    },
  ];

  it("closes only the matching diff tab for a deleted file", () => {
    const tabIds = resolveDiffTabIdsToCloseAfterDelete(tabs, "src/nested/b.ts", false);
    expect(tabIds).toEqual(["diff-src-b"]);
  });

  it("closes descendant diff tabs for a deleted directory (file tabs follow their sessions)", () => {
    const tabIds = resolveDiffTabIdsToCloseAfterDelete(tabs, "src", true);
    expect(tabIds).toEqual(["diff-src-b"]);
  });
});
