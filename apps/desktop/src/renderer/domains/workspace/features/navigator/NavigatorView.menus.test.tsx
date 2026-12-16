// @vitest-environment jsdom

import { mocked, renderFolderProject, renderRepoList, setupNavigatorTests } from "./NavigatorView.testSetup";

// The setup above registers the module mocks, so it must load before these imports.

import { externalAppPreference } from "@renderer/domains/preferences";
import { cachedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("NavigatorView menus", () => {
  setupNavigatorTests();

  it("opens context menu on right click and deletes repository from menu action", async () => {
    renderRepoList();

    fireEvent.contextMenu(screen.getByText("Repo 1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "project.actions.delete" }));
    fireEvent.click(screen.getByRole("button", { name: "project.actions.delete" }));

    await waitFor(() => {
      expect(mocked.deleteProject).toHaveBeenCalledWith("repo-1");
    });
  });

  it("opens context menu on right click and opens repo config from menu action", () => {
    renderRepoList();

    fireEvent.contextMenu(screen.getByText("Repo 1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "project.actions.config" }));

    expect(screen.getByTestId("repo-config-dialog")).toBeTruthy();
  });

  it("opens workspace context menu on right click and deletes workspace from menu action", async () => {
    renderRepoList();

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const closeWorkspaceMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.delete" });
    fireEvent.click(closeWorkspaceMenuItem);
    expect(screen.getByText("workspace.delete.confirm")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "workspace.actions.delete" }));
    await waitFor(() => expect(mocked.closeWorkspace).toHaveBeenCalledWith("workspace-1", { removeBranch: true }));
  });

  it("opens rename dialog from workspace context menu", () => {
    renderRepoList();
    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "workspace.actions.rename" }));

    expect(screen.getByTestId("rename-workspace-dialog")).toBeTruthy();
  });

  it("gives a folder project's row the project menu, which also opens its folder", () => {
    renderFolderProject();

    fireEvent.contextMenu(screen.getByTestId("project-row-notes"));
    expect(screen.getByRole("menuitem", { name: "project.actions.config" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "project.actions.delete" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.rename" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "workspace.actions.openFolderInFinder" }));

    expect(mocked.openEntryInExternalApp).toHaveBeenCalledWith({
      workspaceWorktreePath: "/tmp/notes",
      appId: "system-file-manager",
    });
  });

  it("upgrades a folder project to Git from its row's menu after asking, and shows a refusal", async () => {
    mocked.upgradeProjectToGit.mockRejectedValueOnce(new Error("/tmp/notes is not a Git repository"));
    renderFolderProject();

    fireEvent.contextMenu(screen.getByTestId("project-row-notes"));
    fireEvent.click(screen.getByRole("menuitem", { name: "project.actions.upgradeToGit" }));
    expect(screen.getByText("project.upgradeToGit.confirm")).toBeTruthy();
    expect(mocked.upgradeProjectToGit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "project.actions.upgradeToGit" }));

    expect(await screen.findByText("/tmp/notes is not a Git repository")).toBeTruthy();
    expect(mocked.upgradeProjectToGit).toHaveBeenCalledWith("notes");
  });

  it("offers no Git upgrade for a Git project", () => {
    renderRepoList();

    fireEvent.contextMenu(screen.getByText("Repo 1"));

    expect(screen.queryByRole("menuitem", { name: "project.actions.upgradeToGit" })).toBeNull();
  });

  it("deletes a folder project from its row's menu", async () => {
    renderFolderProject();

    fireEvent.contextMenu(screen.getByTestId("project-row-notes"));
    fireEvent.click(screen.getByRole("menuitem", { name: "project.actions.delete" }));
    fireEvent.click(screen.getByRole("button", { name: "project.actions.delete" }));

    await waitFor(() => {
      expect(mocked.deleteProject).toHaveBeenCalledWith("notes");
    });
  });

  it("opens workspace root in one external app from hover-expanded workspace context submenu", async () => {
    renderRepoList([], undefined, "workspace-1", ["cursor"]);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const openWorkspaceInMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.openInExternalApp" });
    fireEvent.mouseEnter(openWorkspaceInMenuItem);
    fireEvent.click(screen.getByRole("menuitem", { name: "Cursor" }));

    expect(mocked.openEntryInExternalApp).toHaveBeenCalledWith({
      workspaceWorktreePath: "/tmp/worktrees/workspace-1",
      appId: "cursor",
    });
  });

  it("opens workspace root in file manager from workspace context menu", () => {
    renderRepoList();

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "workspace.actions.openInFinder" }));

    expect(mocked.openEntryInExternalApp).toHaveBeenCalledWith({
      workspaceWorktreePath: "/tmp/worktrees/workspace-1",
      appId: "system-file-manager",
    });
  });

  it("shows one first-level quick open action for the last used external app", async () => {
    renderRepoList([], "cursor", "workspace-1", ["cursor"]);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const quickOpenMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.openInExternalAppQuick:Cursor" });
    const quickOpenMenuItemIcon = quickOpenMenuItem.querySelector("img");
    expect(quickOpenMenuItemIcon?.getAttribute("src")).toBe("app-icons/cursor.svg");
    fireEvent.click(quickOpenMenuItem);

    await waitFor(() => {
      expect(mocked.openEntryInExternalApp).toHaveBeenCalledWith({
        workspaceWorktreePath: "/tmp/worktrees/workspace-1",
        appId: "cursor",
      });
      expect(cachedPreference(externalAppPreference)?.lastUsedId).toBe("cursor");
    });
  });

  it("resets workspace submenu state when reopening workspace context menu", async () => {
    renderRepoList([], undefined, "workspace-1", ["cursor"]);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const openWorkspaceInMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.openInExternalApp" });
    fireEvent.mouseEnter(openWorkspaceInMenuItem);
    expect(await screen.findByRole("menuitem", { name: "Cursor" })).toBeTruthy();

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));

    expect(screen.getByRole("menuitem", { name: "workspace.actions.delete" })).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("menuitem", { name: "Cursor" })).toBeNull();
    });
  });

  it("hides workspace external-app action on unsupported platform", () => {
    mocked.rendererPlatform = "win32";
    renderRepoList();

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    expect(screen.getByRole("menuitem", { name: "workspace.actions.openInExplorer" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.openInExternalApp" })).toBeNull();
  });

  it("asks for confirmation before deleting workspace", async () => {
    renderRepoList();

    const workspaceActions = screen.getByTestId("workspace-actions-workspace-1");
    const deleteButton = within(workspaceActions).getByLabelText("workspace.actions.delete");
    fireEvent.click(deleteButton);

    expect(screen.getByText("workspace.delete.confirm")).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "workspace.delete.removeBranch" }) as HTMLInputElement).checked).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "workspace.actions.delete" }));
    await waitFor(() => expect(mocked.closeWorkspace).toHaveBeenCalledWith("workspace-1", { removeBranch: true }));
  });

  it("allows disabling branch removal in workspace delete confirmation", async () => {
    renderRepoList();

    const workspaceActions = screen.getByTestId("workspace-actions-workspace-1");
    const deleteButton = within(workspaceActions).getByLabelText("workspace.actions.delete");
    fireEvent.click(deleteButton);

    const removeBranchCheckbox = screen.getByRole("checkbox", { name: "workspace.delete.removeBranch" });
    fireEvent.click(removeBranchCheckbox);
    expect((removeBranchCheckbox as HTMLInputElement).checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "workspace.actions.delete" }));
    await waitFor(() => expect(mocked.closeWorkspace).toHaveBeenCalledWith("workspace-1", { removeBranch: false }));
  });
});
