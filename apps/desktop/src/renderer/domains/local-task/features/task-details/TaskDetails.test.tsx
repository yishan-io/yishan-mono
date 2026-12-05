// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import { seedProjects, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  refetchDetailsMock,
  resetMockLocalTaskDetails,
  setMockTaskContextMap,
  setMockTaskDetailsErrorMap,
  setMockTaskDetailsLoadStateMap,
  setMockTaskDetailsMap,
} from "../../hooks/localTaskDetailHooks.testUtils";
import { TaskDetails } from "./TaskDetails";

const translation = vi.hoisted(() => ({
  language: "de-DE",
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: translation.language },
  }),
}));
vi.mock("../../hooks/useLocalTaskDetail", async () => {
  return (await import("../../hooks/localTaskDetailHooks.testUtils")).mockLocalTaskDetailHooks;
});
vi.mock("../../hooks/useLocalTaskMutationState", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks;
});
vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});
vi.mock("../../hooks/useLocalTaskMutation", async () =>
  (await import("../../hooks/mutationHooksMock.testUtils")).mutationHooksFrom({}),
);
vi.mock("@renderer/domains/files", () => ({
  parseMarkdownToHtml: vi.fn(async (content: string) => `<p>${content}</p>`),
  MarkdownPreview: ({ content }: { content: string }) => <div data-testid="context-document">{content}</div>,
  FileTree: ({
    files,
    onSelectEntry,
  }: {
    files: string[];
    onSelectEntry?: (input: { path: string; isDirectory: boolean }) => void;
  }) => (
    <button
      type="button"
      data-testid="task-context-file-tree-content"
      onClick={() => onSelectEntry?.({ path: files[0] ?? "", isDirectory: false })}
    >
      {files.join(" ")}
    </button>
  ),
}));
vi.mock("@renderer/ui/project/projectIcons", () => ({
  renderProjectIcon: (iconId: string | undefined) => `project-icon-${iconId}`,
}));

const task = {
  id: "task-1",
  key: "TASK-1",
  projectId: null,
  title: "Task title",
  description: "Task description",
  status: "progressing" as const,
  priority: "medium" as const,
  createdAt: "2026-01-01T12:00:00.000Z",
  updatedAt: "2026-01-02T12:00:00.000Z",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

type Props = ComponentProps<typeof TaskDetails>;

function renderDetails(props: Partial<Props> = {}) {
  return render(<TaskDetails task={task} layout="side-by-side" {...props} />);
}

describe("TaskDetails", () => {
  beforeEach(() => resetMockLocalTaskDetails());
  afterEach(cleanup);

  it("renders detail projection errors and retries", () => {
    setMockTaskDetailsLoadStateMap({ [task.id]: "error" });
    setMockTaskDetailsErrorMap({ [task.id]: "detail projection unavailable" });
    renderDetails();

    expect(screen.getByRole("alert").textContent).toContain("detail projection unavailable");
    fireEvent.click(screen.getByRole("button", { name: "common.actions.retry" }));
    expect(refetchDetailsMock).toHaveBeenCalledExactlyOnceWith(task.id);
  });

  it("formats timestamps with the active i18n locale", () => {
    renderDetails();

    const expectedTimestamp = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(task.updatedAt),
    );
    expect(screen.getByText(expectedTimestamp)).toBeTruthy();
  });

  it("renders the resolved project icon and name", () => {
    setMockTaskDetailsMap({
      [task.id]: {
        task,
        project: { id: "project-1", name: "Project One", icon: "rocket", color: "#3B82F6" },
        workspaces: [],
      },
    });
    renderDetails({ task: { ...task, projectId: "project-1" } });

    expect(screen.getByText("Project One")).toBeTruthy();
    expect(screen.getByTestId("local-task-project-icon").textContent).toBe("project-icon-rocket");
  });

  it.each([
    ["selects the project's primary workspace", "primary" as const, "w1"],
    ["keeps the selection when the project has no primary workspace", "worktree" as const, "other"],
  ])("%s from the project field", (_name, kind, expected) => {
    seedProjects([{ id: "project-1" }]);
    seedWorkspaces([{ id: "w1", projectId: "project-1", kind }]);
    workspaceStore.getState().setSelection({ workspaceId: "other" });
    setMockTaskDetailsMap({
      [task.id]: { task, project: { id: "project-1", name: "One", icon: "rocket", color: "#3B82F6" }, workspaces: [] },
    });
    renderDetails({ task: { ...task, projectId: "project-1" } });

    fireEvent.click(screen.getByTestId("local-task-project-navigation"));

    expect(workspaceStore.getState().activeWorkspaceId).toBe(expected);
  });

  it("retains the project section with a neutral placeholder when a project cannot be resolved", () => {
    setMockTaskDetailsMap({ [task.id]: { task, project: null, workspaces: [] } });
    const { rerender } = renderDetails();
    expect(screen.getByText("localTask.states.globalTask")).toBeTruthy();

    setMockTaskDetailsMap({
      [task.id]: { task: { ...task, projectId: "project-unresolved" }, project: null, workspaces: [] },
    });
    rerender(<TaskDetails task={{ ...task, projectId: "project-unresolved" }} layout="side-by-side" />);
    expect(screen.getByText("localTask.fields.project")).toBeTruthy();
    expect(screen.getAllByText("localTask.states.noValue")).toHaveLength(2);
    expect(screen.queryByText("project-unresolved")).toBeNull();
    expect(screen.queryByText("localTask.states.globalTask")).toBeNull();
  });

  it("renders resolved workspace displays with their kind icons", () => {
    setMockTaskDetailsMap({
      [task.id]: {
        task,
        project: null,
        workspaces: [
          { id: "workspace-local", projectId: "project-1", name: "Local workspace", kind: "local", status: "active" },
          {
            id: "workspace-managed",
            projectId: "project-1",
            name: "Managed workspace",
            kind: "managed",
            status: "active",
          },
          {
            id: "workspace-folder",
            projectId: "project-1",
            name: "Folder workspace",
            kind: "folder",
            status: "closed",
          },
        ],
      },
    });
    renderDetails();

    expect(screen.getByText("Local workspace")).toBeTruthy();
    expect(screen.getByText("Managed workspace")).toBeTruthy();
    expect(screen.getByText("Folder workspace")).toBeTruthy();
    expect(screen.getAllByTestId("local-task-workspace-icon")).toHaveLength(3);
    expect(screen.queryByText("workspace-unresolved-id")).toBeNull();
  });

  it("retains the workspace section with a neutral placeholder while workspace data is unavailable", () => {
    renderDetails();

    expect(screen.getByText("localTask.fields.workspace")).toBeTruthy();
    expect(screen.getAllByText("localTask.states.noValue")).toHaveLength(2);
  });

  it("renders a stable fallback for malformed updated timestamps", () => {
    renderDetails({ task: { ...task, updatedAt: "malformed" } });

    expect(screen.getByText("localTask.states.unknownDate")).toBeTruthy();
    expect(screen.getByText(task.description)).toBeTruthy();
  });

  it("renders context file names from POSIX and Windows paths", () => {
    setMockTaskContextMap({
      [task.id]: {
        directory: "C:\\contexts\\task-1",
        files: [
          { name: "plan.md", path: "C:\\contexts\\task-1\\plan.md" },
          { name: "notes.md", path: "/contexts/task-1/notes.md" },
          { name: "outcome.md", path: "C:\\contexts\\task-1/outcome.md" },
        ],
      },
    });
    renderDetails();

    const contextFileTree = screen.getByTestId("task-context-file-tree-content");
    expect(contextFileTree.textContent).toContain("plan.md");
    expect(contextFileTree.textContent).toContain("notes.md");
    expect(contextFileTree.textContent).toContain("outcome.md");
  });

  it("shows an empty-state placeholder for an empty Task Context directory", () => {
    setMockTaskContextMap({ [task.id]: { directory: "/contexts/task-1", files: [] } });
    renderDetails();

    const contextTitle = screen.getByText("localTask.context.files");
    expect(contextTitle.parentElement?.textContent).toContain("localTask.states.noValue");
    expect(screen.queryByTestId("task-context-file-tree")).toBeNull();
  });

  it("renders only daemon-confirmed context files and shows one on click", () => {
    setMockTaskContextMap({
      [task.id]: { directory: "/contexts/task-1", files: [{ name: "notes.md", path: "/contexts/task-1/notes.md" }] },
    });
    renderDetails();

    expect(screen.getByTestId("task-context-file-tree")).toBeTruthy();
    fireEvent.click(screen.getByTestId("task-context-file-tree-content"));
    expect(screen.getByTestId("context-document").textContent).toBe(`notes of ${task.id}`);
    expect(screen.queryByText("plan.md")).toBeNull();
    expect(screen.queryByText("outcome.md")).toBeNull();
  });

  it("centers the entire detail surface at 1200px without overflowing the pane", () => {
    renderDetails();

    const detailSurface = screen.getByTestId("local-task-detail-layout").parentElement;
    if (!detailSurface) {
      throw new Error("Expected Local Task detail surface");
    }

    const styles = getComputedStyle(detailSurface);
    expect(styles.width).toBe("1200px");
    expect(styles.maxWidth).toBe("100%");
    expect(styles.marginLeft).toBe("auto");
    expect(styles.marginRight).toBe("auto");
  });

  it("keeps the metadata sidebar sticky while the detail content scrolls", () => {
    renderDetails();

    const sidebar = screen.getByTestId("local-task-details-sidebar");
    expect(getComputedStyle(sidebar).position).toBe("sticky");
    expect(getComputedStyle(sidebar).top).toBe("0px");
  });

  it("shows the task key in the metadata sidebar instead of before the title", () => {
    renderDetails();

    const sidebar = screen.getByTestId("local-task-details-sidebar");
    expect(sidebar.textContent).toContain("TASK-1");
    expect(screen.getByRole("heading", { name: task.title }).textContent).toBe(task.title);
  });

  it("keeps the default side-by-side layout on wide containers and stacks at narrow widths", () => {
    renderDetails();

    const layout = screen.getByTestId("local-task-detail-layout");
    const layoutStyles = Array.from(document.styleSheets)
      .flatMap((styleSheet) => Array.from(styleSheet.cssRules))
      .map((rule) => rule.cssText)
      .join(" ");

    expect(getComputedStyle(layout).gridTemplateColumns).toBe("minmax(0, 1fr) 350px");
    expect(layoutStyles).toContain("@container (max-width: 400px)");
    expect(layoutStyles).toContain("grid-template-columns: minmax(0, 1fr)");
  });
});
