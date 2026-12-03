// @vitest-environment jsdom

import "./CreateWorkspaceDialogView.testSetup";
import { sessionStore } from "@renderer/domains/session";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getProjects } from "../../state/projectLookups";
import { CreateWorkspaceDialogView } from "./CreateWorkspaceDialogView";
import {
  getMockedCommands,
  renderDialog,
  setupCreateWorkspaceDialogViewTests,
} from "./CreateWorkspaceDialogView.testRender";

describe("CreateWorkspaceDialogView create flow", () => {
  setupCreateWorkspaceDialogViewTests();

  it("shows manual-only create controls", async () => {
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    expect(screen.getByPlaceholderText("workspace.create.namePlaceholder")).toBeTruthy();
    expect(screen.getByPlaceholderText("workspace.create.branchNameLabel")).toBeTruthy();
  });

  it("keeps branch input empty when no prefix is configured", async () => {
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect((screen.getByPlaceholderText("workspace.create.branchNameLabel") as HTMLInputElement).value).toBe("");
    });
  });

  it("links workspace name to branch name when branch is not manually edited", async () => {
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "My Linked Workspace" },
    });

    await waitFor(() => {
      expect((screen.getByPlaceholderText("workspace.create.branchNameLabel") as HTMLInputElement).value).toBe(
        "my-linked-workspace",
      );
    });
  });

  it("creates workspace using selected repo and source branch", async () => {
    const onClose = vi.fn();
    getMockedCommands().createWorkspace.mockResolvedValueOnce("workspace-2");
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={onClose} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Feature Workspace" },
    });
    fireEvent.click(screen.getByPlaceholderText("workspace.create.sourceBranch"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "feature/alpha" }));
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        nodeId: undefined,
        name: "Feature Workspace",
        sourceBranch: "feature/alpha",
        targetBranch: "feature-workspace",
      });
    });
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(getMockedCommands().openNewWorkspace).toHaveBeenCalledWith("workspace-2", "repo-1");
    });
  });

  it("submits the task to run, with the model list loaded for it", async () => {
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    expect(getMockedCommands().listAgentModels).toHaveBeenCalledWith({ agentKind: "pi" });
    fireEvent.change(screen.getByPlaceholderText("workspace.create.taskPrompt"), {
      target: { value: "Investigate flaky tests" },
    });
    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Task Run Workspace" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        nodeId: undefined,
        name: "Task Run Workspace",
        sourceBranch: "main",
        targetBranch: "task-run-workspace",
        taskRun: {
          agentKind: "pi",
          prompt: "Investigate flaky tests",
          model: undefined,
        },
      });
    });
  });

  it("reloads branches when repository changes", async () => {
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    const repoSelect = screen.getAllByRole("combobox")[0];
    if (!repoSelect) {
      throw new Error("Repository select not found");
    }
    fireEvent.mouseDown(repoSelect);
    fireEvent.click(await screen.findByRole("option", { name: "Repo Two" }));

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-2" });
    });
  });

  it("hides projects that are hidden from the left pane in create mode", async () => {
    seedProjects(getProjects(), { visibleProjectIds: ["repo-1"] });

    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    const repoSelect = screen.getAllByRole("combobox")[0];
    if (!repoSelect) {
      throw new Error("Repository select not found");
    }
    fireEvent.mouseDown(repoSelect);

    expect(await screen.findByRole("option", { name: "Repo One" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Repo Two" })).toBeNull();
  });

  it("falls back to the first visible project when opened with a hidden project id", async () => {
    seedProjects(getProjects(), { visibleProjectIds: ["repo-1"] });

    renderDialog(<CreateWorkspaceDialogView projectId="repo-2" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Visible Repo Workspace" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        nodeId: undefined,
        name: "Visible Repo Workspace",
        sourceBranch: "main",
        targetBranch: "visible-repo-workspace",
      });
    });
  });

  it("keeps the input and shows the error when creation is rejected, then lets the user retry", async () => {
    const onClose = vi.fn();
    getMockedCommands().createWorkspace.mockRejectedValueOnce(new Error("Branch exists"));
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={onClose} />);

    const nameInput = screen.getByPlaceholderText("workspace.create.namePlaceholder") as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Retry Me" } });
    const submit = screen.getByRole("button", { name: /workspace\.actions\.create/ }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);

    expect((await screen.findByRole("alert")).textContent).toContain("Branch exists");
    expect(nameInput.value).toBe("Retry Me");
    expect(onClose).not.toHaveBeenCalled();
    expect(getMockedCommands().openNewWorkspace).not.toHaveBeenCalled();

    getMockedCommands().createWorkspace.mockResolvedValueOnce("workspace-2");
    fireEvent.click(submit);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("creates the workspace on the current daemon node", async () => {
    sessionStore.setState({ daemonId: "daemon-1" });
    seedProjects([{ id: "repo-1", name: "Repo One", localPath: "/tmp/repo-1" }]);
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), { target: { value: "Node" } });
    const submit = screen.getByRole("button", { name: /workspace\.actions\.create/ }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);

    await waitFor(() =>
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "daemon-1" })),
    );
  });

  it("does not override manual repo selection while dialog stays open", async () => {
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    const repoSelect = screen.getAllByRole("combobox")[0];
    if (!repoSelect) {
      throw new Error("Repository select not found");
    }
    fireEvent.mouseDown(repoSelect);
    fireEvent.click(await screen.findByRole("option", { name: "Repo Two" }));

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-2" });
    });

    seedProjects([...getProjects()]);

    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Keep Repo Two" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-2",
        nodeId: undefined,
        name: "Keep Repo Two",
        sourceBranch: "master",
        targetBranch: "keep-repo-two",
      });
    });
  });

  it("prefers main when both main and master branches exist", async () => {
    getMockedCommands().listGitBranches.mockResolvedValue({
      branches: ["master", "main", "feature/alpha"],
    });

    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Prefer Main Workspace" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        nodeId: undefined,
        name: "Prefer Main Workspace",
        sourceBranch: "main",
        targetBranch: "prefer-main-workspace",
      });
    });
  });

  it("does not create workspace when name is empty", async () => {
    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    expect(getMockedCommands().createWorkspace).not.toHaveBeenCalled();
  });
});

describe("CreateWorkspaceDialogView non-git exclusion", () => {
  setupCreateWorkspaceDialogViewTests();

  it("excludes non-git projects from the create dialog project dropdown", async () => {
    seedProjects(getProjects(), { visibleProjectIds: ["repo-1", "repo-2", "repo-plain"] });

    renderDialog(<CreateWorkspaceDialogView projectId="repo-1" onClose={() => {}} />);

    const repoSelect = screen.getAllByRole("combobox")[0];
    if (!repoSelect) {
      throw new Error("Repository select not found");
    }
    fireEvent.mouseDown(repoSelect);

    expect(screen.queryByRole("option", { name: "Plain Folder" })).toBeNull();
    expect(screen.getByRole("option", { name: "Repo One" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Repo Two" })).toBeTruthy();
  });
});
