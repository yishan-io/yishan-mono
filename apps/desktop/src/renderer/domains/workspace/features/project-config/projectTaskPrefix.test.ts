// @vitest-environment jsdom

import { apiMocks, setupProjectDaemonTests } from "../../queries/projectDaemon.testSetup";

import { sessionStore } from "@renderer/domains/session";
import { describe, expect, it, vi } from "vitest";
import { getProjects } from "../../queries/projectLookups";
import { seedProjects } from "../../queries/workspaceData.testUtils";
import { copyProjectTaskPrefix } from "./projectTaskPrefix";
import { ensureProjectTaskPrefix } from "./projectTaskPrefix";

const clipboardMocks = vi.hoisted(() => ({ writeClipboardText: vi.fn() }));
vi.mock("@renderer/platform/clipboard", () => ({ writeClipboardText: clipboardMocks.writeClipboardText }));

describe("project task prefix", () => {
  setupProjectDaemonTests();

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

  it("ensures a missing task prefix and applies it to the project store", async () => {
    seedProjects([
      {
        id: "repo-1",
        name: "Repo 1",
        taskPrefix: null,
      },
    ]);
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.ensureProjectTaskPrefix.mockResolvedValueOnce({
      id: "repo-1",
      taskPrefix: "REPO",
    });

    await ensureProjectTaskPrefix("repo-1");

    expect(apiMocks.ensureProjectTaskPrefix).toHaveBeenCalledWith({ organizationId: "org-1", projectId: "repo-1" });
    expect(getProjects()[0]?.taskPrefix).toBe("REPO");
  });
});
