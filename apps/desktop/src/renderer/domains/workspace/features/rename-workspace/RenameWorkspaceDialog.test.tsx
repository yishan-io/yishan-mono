// @vitest-environment jsdom

import "../create-workspace/CreateWorkspaceDialog.testSetup";

import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  getMockedCommands,
  renameTarget,
  renderDialog,
  setupCreateWorkspaceDialogViewTests,
} from "../create-workspace/CreateWorkspaceDialog.testRender";
import { RenameWorkspaceDialog } from "./RenameWorkspaceDialog";

describe("CreateWorkspaceDialog rename flow", () => {
  setupCreateWorkspaceDialogViewTests();

  it("shows rename mode with editable workspace and branch names only", () => {
    const workspace = renameTarget();

    renderDialog(<RenameWorkspaceDialog workspace={workspace} onClose={() => {}} />);

    expect(getMockedCommands().listGitBranches).not.toHaveBeenCalled();
    expect((screen.getByRole("textbox", { name: "workspace.create.nameLabel" }) as HTMLInputElement).value).toBe(
      "Workspace One",
    );
    expect((screen.getByPlaceholderText("workspace.rename.branchNameLabel") as HTMLInputElement).value).toBe(
      "feature/original",
    );
  });

  it("renames workspace and branch in rename mode", async () => {
    const onClose = vi.fn();
    const workspace = renameTarget();

    renderDialog(<RenameWorkspaceDialog workspace={workspace} onClose={onClose} />);

    fireEvent.change(screen.getByRole("textbox", { name: "workspace.create.nameLabel" }), {
      target: { value: "Workspace Renamed" },
    });
    fireEvent.change(screen.getByPlaceholderText("workspace.rename.branchNameLabel"), {
      target: { value: "feature/renamed" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.rename/ }));

    await waitFor(() => {
      expect(getMockedCommands().renameWorkspace).toHaveBeenCalledWith({
        projectId: "repo-1",
        workspaceId: "workspace-1",
        name: "Workspace Renamed",
      });
    });
    await waitFor(() => {
      expect(getMockedCommands().renameWorkspaceBranch).toHaveBeenCalledWith({
        projectId: "repo-1",
        workspaceId: "workspace-1",
        branch: "feature/renamed",
      });
    });
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("does not close rename dialog when branch rename fails", async () => {
    const onClose = vi.fn();
    getMockedCommands().renameWorkspaceBranch.mockRejectedValueOnce(new Error("rename failed"));
    const workspace = renameTarget();

    renderDialog(<RenameWorkspaceDialog workspace={workspace} onClose={onClose} />);

    fireEvent.change(screen.getByPlaceholderText("workspace.rename.branchNameLabel"), {
      target: { value: "feature/renamed" },
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace\.actions\.rename/ }));

    await waitFor(() => {
      expect(getMockedCommands().renameWorkspaceBranch).toHaveBeenCalled();
    });
    expect((await screen.findByRole("alert")).textContent).toContain("rename failed");
    expect(onClose).not.toHaveBeenCalled();
  });
});
