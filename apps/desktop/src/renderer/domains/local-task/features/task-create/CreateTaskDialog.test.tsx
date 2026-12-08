// @vitest-environment jsdom

import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  resetMockLocalTaskCatalogs,
  setMockTagCatalog,
  setMockTemplates,
} from "../../hooks/localTaskCatalogHooks.testUtils";
import { resetMockLocalTaskDetails } from "../../hooks/localTaskDetailHooks.testUtils";
import { resetMockTaskHub, setMockMutationLoading } from "../../hooks/taskHubHooks.testUtils";
import { resetMockWorkspaceLocalTasks } from "../../hooks/workspaceLocalTaskHooks.testUtils";
import { localTaskKeys } from "../../queries/localTaskQueries";
import { localTaskStore } from "../../state/localTaskStore";
import { DEFAULT_LOCAL_TASK_TEMPLATE, localTaskTemplateStore } from "../../state/localTaskTemplateStore";
import { CreateTaskDialog } from "./CreateTaskDialog";

const commands = vi.hoisted(() => ({
  createAndLinkLocalTask: vi.fn(),
  createLocalTask: vi.fn(),
  createLocalTaskTag: vi.fn(),
  linkLocalTaskWorkspace: vi.fn(),
}));

vi.mock("../../hooks/useLocalTaskMutationState", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks;
});
vi.mock("../../hooks/useTaskHub", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockTaskHubHooks;
});
vi.mock("../../hooks/useWorkspaceLocalTasks", async () => {
  return (await import("../../hooks/workspaceLocalTaskHooks.testUtils")).mockWorkspaceLocalTaskHooks;
});
vi.mock("../../hooks/useLocalTaskDetail", async () => {
  return (await import("../../hooks/localTaskDetailHooks.testUtils")).mockLocalTaskDetailHooks;
});
vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});
vi.mock("../../hooks/useLocalTaskMutation", async () =>
  (await import("../../hooks/mutationHooksMock.testUtils")).mutationHooksFrom(commands),
);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { error?: string }) => (values?.error ? `${key} ${values.error}` : key),
    i18n: { language: "en-US" },
  }),
}));

const workspaceMocks = vi.hoisted(() => ({
  workspaces: [
    {
      id: "folder-workspace-1",
      projectId: "",
      name: "Local Folder",
      sourceBranch: "",
      branch: "",
      kind: "folder",
    },
  ],
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 36,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 36, size: 36 })),
    scrollToIndex: vi.fn(),
    measureElement: vi.fn(),
  }),
}));
vi.mock("@renderer/ui/project/projectIcons", () => ({
  renderProjectIcon: (icon: string | undefined) => <span data-testid="project-icon" data-icon={icon} />,
}));
vi.mock("@renderer/domains/workspace", () => ({
  useProjects: () => [
    {
      id: "project-1",
      name: "Renderer Project",
      icon: "bug",
      color: "error.main",
    },
  ],
  workspaceStore: (selector: (state: { workspaces: typeof workspaceMocks.workspaces }) => unknown) =>
    selector({ workspaces: workspaceMocks.workspaces }),
  getWorkspace: (id?: string) => workspaceMocks.workspaces.find((workspace) => workspace.id === id),
  useWorkspaces: () => workspaceMocks.workspaces,
  useProjectsAndFolders: () => [
    { id: "project-1", kind: "project", name: "Renderer Project", icon: "bug", color: "error.main" },
    ...workspaceMocks.workspaces
      .filter((workspace) => workspace.kind === "folder")
      .map((folder) => ({
        id: folder.id,
        kind: "folder",
        name: folder.name,
        icon: "folder",
        color: "text.secondary",
        workspace: folder,
      })),
  ],
}));
vi.mock("@renderer/ui/common/VirtualizedListbox", () => ({
  VirtualizedListbox: ({ children, ...props }: React.HTMLAttributes<HTMLUListElement>) => (
    <ul {...props}>{children}</ul>
  ),
}));
vi.mock("./DescriptionEditor", () => ({
  DescriptionEditor: ({
    ariaLabel,
    disabled,
    onChange,
    placeholder,
    value,
  }: {
    ariaLabel: string;
    disabled: boolean;
    onChange: (markdown: string) => void;
    placeholder: string;
    value: string;
  }) => (
    <textarea
      aria-label={ariaLabel}
      data-testid="local-task-description-editor"
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      value={value}
    />
  ),
}));

const createdTask = {
  id: "task-created",
  key: "TASK-1",
  projectId: "project-1",
  title: "Created task",
  description: "Description",
  status: "progressing" as const,
  priority: "medium" as const,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

const initialState = localTaskStore.getState();

function renderDialog(workspaceId?: string) {
  return render(<CreateTaskDialog open onClose={vi.fn()} workspaceId={workspaceId} />);
}

function getTitleInput() {
  return screen.getByRole("textbox", { name: "localTask.fields.title" });
}

function submitDialog() {
  const form = getTitleInput().closest("form");
  if (!form) throw new Error("Expected create task form");
  fireEvent.submit(form);
}

describe("CreateTaskDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    commands.createLocalTask.mockResolvedValue(undefined);
    commands.createLocalTaskTag.mockImplementation(async (name: string) => ({
      id: `tag-${name}`,
      key: name,
      name,
      aliases: [name],
      color: null,
    }));
    commands.createAndLinkLocalTask.mockResolvedValue({ status: "linked", task: createdTask });
    commands.linkLocalTaskWorkspace.mockResolvedValue(undefined);
    setMockTagCatalog([]);
    localTaskStore.setState({ ...initialState });
    const templates = {
      templates: [DEFAULT_LOCAL_TASK_TEMPLATE, { id: "bug", name: "Bug", content: "## Reproduction\n\nSteps" }],
      agentDefaultId: "default",
    };
    // The dialog reads templates with fetchQuery; the template controls use the hooks.
    rendererQueryClient.setQueryData(localTaskKeys.templates(getQueryScope()), templates);
    setMockTemplates(templates);
    localTaskTemplateStore.getState().setSelectedTemplateId("");
  });

  afterEach(() => {
    resetMockLocalTaskDetails();
    resetMockWorkspaceLocalTasks();
    resetMockTaskHub();
    resetMockLocalTaskCatalogs();
    rendererQueryClient.clear();
    cleanup();
    localTaskStore.setState(initialState, true);
    localTaskTemplateStore.setState({ selectedTemplateId: "" });
    window.localStorage.clear();
  });

  it("labels every field above its control, with icons, in a medium dialog", () => {
    renderDialog();

    const dialog = screen.getByRole("dialog");
    expect(dialog.classList.contains("MuiDialog-paperWidthMd")).toBe(true);
    expect(getTitleInput()).toBeTruthy();
    expect(screen.getByText("localTask.fields.title", { selector: "label" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "localTask.fields.project" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "localTask.fields.description" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "localTask.tags.add" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "localTask.fields.priority" })).toBeTruthy();
    expect(dialog.querySelector(".MuiInputLabel-root")).toBeNull();

    const projectInput = screen.getByRole("combobox", { name: "localTask.fields.project" });
    fireEvent.mouseDown(projectInput);
    const projectOption = screen.getByRole("option", { name: "Renderer Project" });
    expect(projectOption.querySelector('[data-testid="project-icon"]')).toBeTruthy();
    fireEvent.click(projectOption);
    expect(screen.getAllByTestId("project-icon")).toHaveLength(1);

    const prioritySelect = screen.getByRole("combobox", { name: "localTask.fields.priority" });
    expect(prioritySelect.querySelector('[data-testid="local-task-priority-icon"]')).toBeTruthy();
    fireEvent.mouseDown(prioritySelect);
    expect(screen.getAllByTestId("local-task-priority-icon")).toHaveLength(4);
  });

  it("prefills the editable Markdown description from the daemon agent-default template", async () => {
    renderDialog();

    await waitFor(() =>
      expect((screen.getByTestId("local-task-description-editor") as HTMLTextAreaElement).value).toContain("## Goal"),
    );
  });

  it("prefills the editable Markdown description from an explicitly selected template", async () => {
    localTaskTemplateStore.getState().setSelectedTemplateId("bug");
    renderDialog();

    await waitFor(() =>
      expect((screen.getByTestId("local-task-description-editor") as HTMLTextAreaElement).value).toBe(
        "## Reproduction\n\nSteps",
      ),
    );
  });

  it("renders tag options outside the dialog so they are not clipped by the description editor toolbar", () => {
    setMockTagCatalog([
      {
        id: "tag-backend",
        key: "backend",
        name: "Backend",
        aliases: ["Backend", "backend"],
        color: null,
      },
    ]);
    renderDialog();

    const dialog = screen.getByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "localTask.tags.add" }));

    expect(dialog.contains(screen.getByRole("option", { name: "Backend" }))).toBe(false);
  });

  it("selects a folder workspace as a project without sending an organization ID", async () => {
    renderDialog();
    fireEvent.change(getTitleInput(), { target: { value: "Folder task" } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "localTask.fields.project" }));
    fireEvent.click(screen.getByRole("option", { name: "Local Folder" }));

    submitDialog();

    await waitFor(() =>
      expect(commands.createLocalTask).toHaveBeenCalledWith({
        id: expect.any(String),
        projectId: "folder-workspace-1",
        projectKind: "folder",
        projectName: "Local Folder",
        organizationId: undefined,
        title: "Folder task",
        description: "",
        priority: "medium",
        tagIds: [],
      }),
    );
  });

  it("submits the selected metadata and Markdown emitted by the description editor", async () => {
    renderDialog();
    await waitFor(() =>
      expect((screen.getByTestId("local-task-description-editor") as HTMLTextAreaElement).value).toContain("## Goal"),
    );
    fireEvent.change(getTitleInput(), { target: { value: "  New task  " } });
    fireEvent.change(screen.getByTestId("local-task-description-editor"), { target: { value: "  **Markdown**  " } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "localTask.fields.project" }));
    fireEvent.click(screen.getByRole("option", { name: "Renderer Project" }));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "localTask.fields.priority" }));
    fireEvent.click(screen.getByRole("option", { name: "localTask.priority.high" }));
    fireEvent.click(screen.getByRole("button", { name: "localTask.tags.add" }));
    const tagsInput = screen.getByRole("textbox", { name: "localTask.fields.tags" });
    fireEvent.change(tagsInput, { target: { value: "Café" } });
    fireEvent.keyDown(tagsInput, { key: "Enter" });
    await waitFor(() => expect(commands.createLocalTaskTag).toHaveBeenCalledWith("Café"));
    for (const backdrop of document.querySelectorAll(".MuiPopover-root > .MuiBackdrop-root")) fireEvent.click(backdrop);
    await screen.findByRole("textbox", { name: "localTask.fields.title" });

    submitDialog();

    await waitFor(() =>
      expect(commands.createLocalTask).toHaveBeenCalledWith({
        id: expect.any(String),
        projectId: "project-1",
        title: "New task",
        description: "**Markdown**",
        priority: "high",
        tagIds: ["tag-Café"],
      }),
    );
  });

  it("offers only a template picker, which replaces the description", async () => {
    renderDialog();
    await waitFor(() =>
      expect((screen.getByTestId("local-task-description-editor") as HTMLTextAreaElement).value).toContain("## Goal"),
    );

    expect(screen.queryByRole("textbox", { name: "localTask.templates.name" })).toBeNull();
    expect(screen.queryByRole("button", { name: "localTask.templates.save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "localTask.templates.delete" })).toBeNull();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "localTask.templates.select" }));
    fireEvent.click(screen.getByRole("option", { name: "Bug" }));

    expect((screen.getByTestId("local-task-description-editor") as HTMLTextAreaElement).value).toBe(
      "## Reproduction\n\nSteps",
    );
    expect(localTaskTemplateStore.getState().selectedTemplateId).toBe("bug");
  });

  it("falls back to the agent-default template when the selected one was deleted", async () => {
    localTaskTemplateStore.getState().setSelectedTemplateId("deleted");
    renderDialog();

    await waitFor(() =>
      expect((screen.getByTestId("local-task-description-editor") as HTMLTextAreaElement).value).toContain("## Goal"),
    );
  });

  it("manages templates in a dialog over the form without losing the draft", async () => {
    const onClose = vi.fn();
    render(<CreateTaskDialog open onClose={onClose} />);
    fireEvent.change(getTitleInput(), { target: { value: "Keep me" } });

    fireEvent.click(screen.getByRole("button", { name: "localTask.templates.manage" }));

    expect(screen.getByRole("list", { name: "localTask.templates.settings.list" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "common.actions.close" }));
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect((getTitleInput() as HTMLInputElement).value).toBe("Keep me"));
  });

  it("disables every mutable control while a mutation is loading", () => {
    renderDialog();
    setMockMutationLoading(true);

    expect((getTitleInput() as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("combobox", { name: "localTask.fields.project" }) as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("local-task-description-editor") as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "localTask.tags.add" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("combobox", { name: "localTask.fields.priority" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
    expect((screen.getByRole("button", { name: "common.actions.cancel" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows command failures in the dialog", async () => {
    commands.createLocalTask.mockRejectedValueOnce(new Error("create failed"));
    renderDialog();
    fireEvent.change(getTitleInput(), { target: { value: "Broken task" } });

    submitDialog();

    expect((await screen.findByRole("alert")).textContent).toContain("create failed");
  });

  it("reuses the create attempt ID after a failed create", async () => {
    commands.createLocalTask.mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValueOnce(createdTask);
    renderDialog();
    fireEvent.change(getTitleInput(), { target: { value: "Retry task" } });

    submitDialog();
    await screen.findByRole("alert");
    submitDialog();

    await waitFor(() => expect(commands.createLocalTask).toHaveBeenCalledTimes(2));
    const [firstInput, secondInput] = commands.createLocalTask.mock.calls.map(([input]) => input);
    expect(firstInput.id).toEqual(expect.any(String));
    expect(secondInput.id).toBe(firstInput.id);
  });

  it("creates a new attempt ID after an externally controlled close and reopen", async () => {
    commands.createLocalTask.mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValueOnce(createdTask);
    const onClose = vi.fn();
    const { rerender } = render(<CreateTaskDialog open onClose={onClose} />);
    fireEvent.change(getTitleInput(), { target: { value: "Retry after reopen" } });

    submitDialog();
    await screen.findByRole("alert");

    rerender(<CreateTaskDialog open={false} onClose={onClose} />);
    rerender(<CreateTaskDialog open onClose={onClose} />);
    submitDialog();

    await waitFor(() => expect(commands.createLocalTask).toHaveBeenCalledTimes(2));
    const [firstInput, secondInput] = commands.createLocalTask.mock.calls.map(([input]) => input);
    expect(secondInput.id).not.toBe(firstInput.id);
  });

  it("retains a created task and retries only its failed workspace link", async () => {
    commands.createAndLinkLocalTask.mockResolvedValueOnce({
      status: "created",
      task: createdTask,
      linkError: "link failed",
    });
    renderDialog("workspace-1");
    fireEvent.change(getTitleInput(), { target: { value: "Created task" } });

    submitDialog();
    expect((await screen.findByRole("alert")).textContent).toContain("link failed");
    submitDialog();

    await waitFor(() => expect(commands.linkLocalTaskWorkspace).toHaveBeenCalledWith("task-created", "workspace-1"));
    expect(commands.createAndLinkLocalTask).toHaveBeenCalledTimes(1);
  });
});
