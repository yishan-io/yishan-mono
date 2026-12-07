// @vitest-environment jsdom

import "./CreateWorkspaceDialog.testSetup";
import { seedProjects } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getProjects } from "../../queries/projectLookups";
import { CreateWorkspaceDialog } from "./CreateWorkspaceDialog";
import {
  branchList,
  getMockedCommands,
  renderDialog,
  setupCreateWorkspaceDialogViewTests,
} from "./CreateWorkspaceDialog.testRender";

describe("CreateWorkspaceDialog create flow", () => {
  setupCreateWorkspaceDialogViewTests();

  it("shows manual-only create controls", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    expect(screen.getByRole("textbox", { name: "workspace.create.nameLabel" })).toBeTruthy();
    expect(screen.getByPlaceholderText("workspace.create.branchNameLabel")).toBeTruthy();
  });

  it("keeps branch input empty when no prefix is configured", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect((screen.getByPlaceholderText("workspace.create.branchNameLabel") as HTMLInputElement).value).toBe("");
    });
  });

  it("links workspace name to branch name when branch is not manually edited", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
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
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={onClose} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
      target: { value: "Feature Workspace" },
    });
    fireEvent.click(screen.getByRole("textbox", { name: "workspace.create.sourceBranch" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "feature/alpha" }));
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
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
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    expect(getMockedCommands().listAgentModels).toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText("workspace.create.taskPrompt"), {
      target: { value: "Investigate flaky tests" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
      target: { value: "Task Run Workspace" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        name: "Task Run Workspace",
        sourceBranch: "main",
        targetBranch: "task-run-workspace",
        taskRun: {
          agentKind: "ys",
          prompt: "Investigate flaky tests",
          model: undefined,
        },
      });
    });
  });

  it("runs the task with Claude Code and one of its models when it is installed and picked", async () => {
    getMockedCommands().listCliStatuses.mockResolvedValue([
      { toolId: "claude", category: "agent", label: "Claude Code", installed: true, statusDetail: "" },
    ]);
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    fireEvent.mouseDown(await screen.findByRole("combobox", { name: "workspace.create.taskAgent" }));
    fireEvent.click(screen.getByRole("option", { name: "workspace.create.taskAgentClaude" }));
    await waitFor(() => {
      expect(getMockedCommands().listClaudeModels).toHaveBeenCalledWith({ agentKind: "claude" });
    });
    fireEvent.click(await screen.findByRole("combobox", { name: "workspace.create.taskModelLabel" }));
    fireEvent.click(await screen.findByRole("button", { name: "Opus" }));
    fireEvent.change(screen.getByPlaceholderText("workspace.create.taskPrompt"), {
      target: { value: "Fix the build" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
      target: { value: "Claude Run" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith(
        expect.objectContaining({ taskRun: { agentKind: "claude", prompt: "Fix the build", model: "opus" } }),
      );
    });
  });

  it("offers no agent choice when Claude Code is not installed", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => expect(getMockedCommands().listCliStatuses).toHaveBeenCalled());
    expect(screen.queryByRole("combobox", { name: "workspace.create.taskAgent" })).toBeNull();
  });

  it("reloads branches when repository changes", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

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

    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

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

    renderDialog(<CreateWorkspaceDialog projectId="repo-2" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
      target: { value: "Visible Repo Workspace" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        name: "Visible Repo Workspace",
        sourceBranch: "main",
        targetBranch: "visible-repo-workspace",
      });
    });
  });

  it("keeps the input and shows the error when creation is rejected, then lets the user retry", async () => {
    const onClose = vi.fn();
    getMockedCommands().createWorkspace.mockRejectedValueOnce(new Error("Branch exists"));
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={onClose} />);

    const nameInput = screen.getByRole("textbox", { name: "workspace.create.nameLabel" }) as HTMLInputElement;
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

  it("does not override manual repo selection while dialog stays open", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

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

    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
      target: { value: "Keep Repo Two" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-2",
        name: "Keep Repo Two",
        sourceBranch: "master",
        targetBranch: "keep-repo-two",
      });
    });
  });

  it("prefers main when both main and master branches exist", async () => {
    getMockedCommands().listGitBranches.mockResolvedValue(branchList(["master", "main", "feature/alpha"]));

    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
      target: { value: "Prefer Main Workspace" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        name: "Prefer Main Workspace",
        sourceBranch: "main",
        targetBranch: "prefer-main-workspace",
      });
    });
  });

  it("does not create workspace when name is empty", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().listGitBranches).toHaveBeenCalledWith({ workspaceId: "workspace-repo-1" });
    });

    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    expect(getMockedCommands().createWorkspace).not.toHaveBeenCalled();
  });
});
