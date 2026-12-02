// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceTaskLinkRow } from "./WorkspaceTaskLinkRow";

vi.mock("../../hooks/useLocalTaskMutations", () => ({
  useUnlinkLocalTaskWorkspace: () => ({ mutate: vi.fn() }),
}));
vi.mock("../../hooks/useLocalTaskMutationState", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks;
});
vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const task = {
  id: "task-1",
  key: "TASK-1",
  projectId: null,
  title: "Tagged task",
  description: "",
  status: "progressing" as const,
  priority: "high" as const,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [
    { id: "tag-1", name: "Frontend" },
    { id: "tag-2", name: "Desktop" },
    { id: "tag-3", name: "Urgent" },
  ],
};

const link = {
  id: "link-1",
  localTaskId: task.id,
  workspaceId: "workspace-1",
  status: "progressing" as const,
  linkedAt: "2026-01-01",
  unlinkedAt: null,
};

describe("WorkspaceTaskLinkRow", () => {
  afterEach(cleanup);

  it("renders the linked task status instead of the stale link status", () => {
    render(<WorkspaceTaskLinkRow link={link} task={{ ...task, status: "done" }} selected={false} onSelect={vi.fn()} />);

    expect(screen.getByRole("img", { name: "localTask.status.done" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "localTask.status.progressing" })).toBeNull();
  });

  it("renders tags in a separate row below the task title", () => {
    render(<WorkspaceTaskLinkRow link={link} task={task} selected={false} onSelect={vi.fn()} />);

    const title = screen.getByText("Tagged task");
    const tagRow = screen.getByTestId("workspace-task-card-tags");
    const card = title.closest(".MuiCard-root");
    expect(card).toBeTruthy();
    if (!card) return;

    expect(title.compareDocumentPosition(tagRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(getComputedStyle(card).padding).toBe("10px");
    expect(getComputedStyle(card).marginBottom).toBe("4px");
    expect(getComputedStyle(title).fontSize).toBe("0.875rem");
    expect(screen.getByText("Frontend")).toBeTruthy();
    expect(screen.getByText("Desktop")).toBeTruthy();
    expect(screen.getByText("Urgent")).toBeTruthy();
    expect(screen.queryByText("+1")).toBeNull();
  });
});
