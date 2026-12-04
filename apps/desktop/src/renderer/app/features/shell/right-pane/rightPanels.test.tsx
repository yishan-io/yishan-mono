// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

vi.mock("@renderer/domains/files", () => ({
  filesRightPanel: () => ({ id: "files", labelKey: "files.files", icon: () => null, render: () => null }),
}));
vi.mock("@renderer/domains/local-task", () => ({
  tasksRightPanel: { id: "tasks", labelKey: "localTask.title", icon: () => null, render: () => null },
}));
vi.mock("@renderer/domains/git", () => ({
  useChangeKinds: () => ({}),
  changesRightPanel: {
    id: "changes",
    labelKey: "files.changes",
    icon: () => null,
    requiresGit: true,
    render: () => null,
  },
  pullRequestRightPanel: {
    id: "pr",
    labelKey: "workspace.pr.tab",
    icon: () => null,
    requiresGit: true,
    render: () => null,
  },
}));

import { availableRightPanels, pickPanelId, rightPanels } from "./rightPanels";

describe("rightPanels", () => {
  it("lists files, tasks, changes and pr in tab order", () => {
    expect(rightPanels.map((panel) => panel.id)).toEqual(["files", "tasks", "changes", "pr"]);
  });

  it("hides git panels for workspaces without git features", () => {
    expect(availableRightPanels(rightPanels, true).map((panel) => panel.id)).toEqual([
      "files",
      "tasks",
      "changes",
      "pr",
    ]);
    expect(availableRightPanels(rightPanels, false).map((panel) => panel.id)).toEqual(["files", "tasks"]);
  });

  it("keeps an available selection and falls back to files otherwise", () => {
    expect(pickPanelId(rightPanels, "pr", true)).toBe("pr");
    expect(pickPanelId(rightPanels, "tasks", false)).toBe("tasks");
    expect(pickPanelId(rightPanels, "changes", false)).toBe("files");
    expect(pickPanelId(rightPanels, "unknown", true)).toBe("files");
  });
});
