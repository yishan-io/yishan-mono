// @vitest-environment jsdom

import "./CreateWorkspaceDialog.testSetup";

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { workspaceSettingsStore } from "../../state/workspaceSettingsStore";
import { CreateWorkspaceDialog } from "./CreateWorkspaceDialog";
import {
  getMockedCommands,
  renderDialog,
  setupCreateWorkspaceDialogViewTests,
} from "./CreateWorkspaceDialog.testRender";

describe("CreateWorkspaceDialog branch behavior", () => {
  setupCreateWorkspaceDialogViewTests();

  it("autocompletes prefix-only branch from workspace name", async () => {
    workspaceSettingsStore.setState(
      {
        ...workspaceSettingsStore.getState(),
        prefixMode: "custom",
        customPrefix: "Team Core",
      },
      true,
    );

    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect((screen.getByPlaceholderText("workspace.create.branchNameLabel") as HTMLInputElement).value).toBe(
        "team-core/",
      );
    });

    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Fix Login Timeout" },
    });

    await waitFor(() => {
      expect((screen.getByPlaceholderText("workspace.create.branchNameLabel") as HTMLInputElement).value).toBe(
        "team-core/fix-login-timeout",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        nodeId: undefined,
        name: "Fix Login Timeout",
        sourceBranch: "main",
        targetBranch: "team-core/fix-login-timeout",
      });
    });
  });

  it("keeps manually edited full branch value", async () => {
    workspaceSettingsStore.setState(
      {
        ...workspaceSettingsStore.getState(),
        prefixMode: "custom",
        customPrefix: "Team Core",
      },
      true,
    );

    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    const branchInput = (await screen.findByPlaceholderText("workspace.create.branchNameLabel")) as HTMLInputElement;
    fireEvent.change(branchInput, { target: { value: "team-core/manual-branch" } });
    fireEvent.change(screen.getByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Manual Prefix Workspace" },
    });

    await waitFor(() => {
      expect((screen.getByPlaceholderText("workspace.create.branchNameLabel") as HTMLInputElement).value).toBe(
        "team-core/manual-branch",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.create/ }));

    await waitFor(() => {
      expect(getMockedCommands().createWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        nodeId: undefined,
        name: "Manual Prefix Workspace",
        sourceBranch: "main",
        targetBranch: "team-core/manual-branch",
      });
    });
  });

  it("does not create a workspace on a branch that is only the prefix", async () => {
    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    fireEvent.change(await screen.findByPlaceholderText("workspace.create.namePlaceholder"), {
      target: { value: "Fix Login" },
    });
    const create = screen.getByRole("button", { name: /workspace\.actions\.create/ }) as HTMLButtonElement;
    await waitFor(() => expect(create.disabled).toBe(false));

    fireEvent.change(screen.getByPlaceholderText("workspace.create.branchNameLabel"), {
      target: { value: "team-core/" },
    });
    expect(create.disabled).toBe(true);
  });

  it("uses git author for user prefix when configured", async () => {
    workspaceSettingsStore.setState(
      {
        ...workspaceSettingsStore.getState(),
        prefixMode: "user",
      },
      true,
    );

    seedWorkspaces([
      {
        id: "workspace-author-1",
        projectId: "repo-1",
        name: "Repo One",
        sourceBranch: "main",
        branch: "main",
        localPath: "/tmp/repo-1",
      },
    ]);

    renderDialog(<CreateWorkspaceDialog projectId="repo-1" onClose={() => {}} />);

    await waitFor(() => {
      expect(getMockedCommands().getGitAuthorName).toHaveBeenCalledWith({
        workspaceId: "workspace-author-1",
      });
    });

    await waitFor(() => {
      expect((screen.getByPlaceholderText("workspace.create.branchNameLabel") as HTMLInputElement).value).toBe(
        "alice-chen/",
      );
    });
  });
});
