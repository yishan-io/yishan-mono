// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/domains/files", () => ({
  filesRightPanel: { id: "files", labelKey: "files.files", icon: () => null, render: () => null },
}));
vi.mock("@renderer/domains/local-task", () => ({
  tasksRightPanel: { id: "tasks", labelKey: "localTask.title", icon: () => null, render: () => null },
}));
vi.mock("@renderer/domains/git", async () => {
  const { gitProjectionStore } = await import("../../../domains/git/state/gitProjectionStore");
  return {
    changesRightPanel: {
      id: "changes",
      labelKey: "files.changes",
      icon: () => null,
      requiresGit: true,
      useBadgeCount: (workspaceId: string) =>
        gitProjectionStore((state) => state.gitChangesCountByWorkspaceId[workspaceId] ?? 0),
      render: () => null,
    },
    pullRequestRightPanel: {
      id: "pr",
      labelKey: "workspace.pr.tab",
      icon: () => null,
      requiresGit: true,
      render: () => null,
    },
  };
});

import { gitProjectionStore } from "../../../domains/git/state/gitProjectionStore";
import { availableRightPanels, resolveActiveRightPanelId, rightPanels } from "./rightPanels";

afterEach(() => {
  cleanup();
});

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
    expect(resolveActiveRightPanelId(rightPanels, "pr", true)).toBe("pr");
    expect(resolveActiveRightPanelId(rightPanels, "tasks", false)).toBe("tasks");
    expect(resolveActiveRightPanelId(rightPanels, "changes", false)).toBe("files");
    expect(resolveActiveRightPanelId(rightPanels, "unknown", true)).toBe("files");
  });

  it("reads the changes badge count by workspace id", () => {
    const changes = rightPanels.find((panel) => panel.id === "changes");
    gitProjectionStore.setState({ gitChangesCountByWorkspaceId: { w1: 3 } });
    function Probe({ id }: { id: string }) {
      return <span data-testid="count">{changes?.useBadgeCount?.(id)}</span>;
    }
    render(<Probe id="w1" />);
    expect(screen.getByTestId("count").textContent).toBe("3");
    cleanup();
    render(<Probe id="other" />);
    expect(screen.getByTestId("count").textContent).toBe("0");
  });
});
