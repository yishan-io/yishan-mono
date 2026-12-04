// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { seedProjects } from "../../queries/workspaceData.testUtils";
import { copyProjectTaskPrefix } from "./copyTaskPrefix";

const clipboardMocks = vi.hoisted(() => ({ writeClipboardText: vi.fn() }));
vi.mock("@renderer/platform/clipboard", () => ({ writeClipboardText: clipboardMocks.writeClipboardText }));

describe("copyProjectTaskPrefix", () => {
  it("copies an existing task prefix through the clipboard boundary", async () => {
    seedProjects([
      {
        id: "repo-1",
        name: "Repo 1",
        taskPrefix: "REPO",
      },
    ]);

    await copyProjectTaskPrefix("repo-1");

    expect(clipboardMocks.writeClipboardText).toHaveBeenCalledWith("REPO");
  });

  it("surfaces clipboard failures from copying a task prefix", async () => {
    seedProjects([
      {
        id: "repo-1",
        name: "Repo 1",
        taskPrefix: "REPO",
      },
    ]);
    clipboardMocks.writeClipboardText.mockRejectedValueOnce(new Error("Clipboard unavailable"));

    await expect(copyProjectTaskPrefix("repo-1")).rejects.toThrow("Clipboard unavailable");
  });
});
