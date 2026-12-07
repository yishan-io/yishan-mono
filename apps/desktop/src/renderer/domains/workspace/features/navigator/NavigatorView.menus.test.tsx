// @vitest-environment jsdom

import { externalAppPreference } from "@renderer/domains/preferences";
import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { mocked, renderFolderList, renderRepoList, setupNavigatorTests } from "./NavigatorView.testSetup";

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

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
    expect(closeWorkspaceMenuItem.querySelector(".MuiListItemIcon-root")).not.toBeNull();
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

  it("shows delete-folder only (no git rename/delete) for a folder workspace context menu", async () => {
    mocked.listDetectedExternalAppIds.mockResolvedValue(["cursor"]);
    seedPreference(externalAppPreference, { lastUsedId: "cursor" });
    renderFolderList();

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-folder-1"));

    // Folder menu = open-in-file-manager + edit + delete-folder. No git actions.
    expect(screen.getByRole("menuitem", { name: "workspace.actions.openFolderInFinder" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.openInFinder" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "workspace.actions.deleteFolder" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.rename" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.delete" })).toBeNull();
    // External-app (IDE/quick-open) entries are hidden for folders even when
    // a usable app is detected for regular workspaces.
    expect(screen.queryByRole("menuitem", { name: /^workspace.actions.openInExternalAppQuick:/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.openInExternalApp" })).toBeNull();
  });

  it("opens the edit-folder dialog from the folder context menu", () => {
    renderFolderList();

    fireEvent.contextMenu(screen.getByTestId("workspace-row-folder-1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "workspace.actions.editFolder" }));

    expect(screen.getByText("workspace.folder.title")).toBeTruthy();
    expect((screen.getByLabelText("workspace.folder.name") as HTMLInputElement).value).toBe("My Folder");
  });

  it("closes the folder from the folder context menu", async () => {
    renderFolderList();

    fireEvent.contextMenu(screen.getByTestId("workspace-row-folder-1"));
    const deleteItem = screen.getByRole("menuitem", { name: "workspace.actions.deleteFolder" });
    expect(deleteItem.querySelector(".MuiListItemIcon-root")).not.toBeNull();
    // A divider sets the delete apart from the other entries.
    expect(deleteItem.previousElementSibling?.classList.contains("MuiDivider-root")).toBe(true);
    fireEvent.click(deleteItem);

    // Nothing is removed until the confirmation.
    expect(screen.getByText("workspace.folder.deleteConfirm")).toBeTruthy();
    expect(mocked.closeWorkspace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "workspace.actions.deleteFolder" }));

    await waitFor(() => {
      expect(mocked.closeWorkspace).toHaveBeenCalledWith("folder-1");
    });
  });

  it("shows detected external apps directly in workspace context submenu when host detection succeeds", async () => {
    renderRepoList([], undefined, "workspace-1", ["cursor", "jetbrains-webstorm"]);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const openWorkspaceInMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.openInExternalApp" });
    fireEvent.mouseEnter(openWorkspaceInMenuItem);

    expect(await screen.findByRole("menuitem", { name: "Cursor" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "WebStorm" })).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole("menuitem", { name: "JetBrains" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Zed" })).toBeNull();
    });
  });

  it("hides the workspace external-app submenu while app detection is still loading", async () => {
    const deferredDetectedAppIds = createDeferred<string[]>();
    renderRepoList([], undefined, "workspace-1", deferredDetectedAppIds.promise);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.openInExternalApp" })).toBeNull();
  });

  it("hides the workspace external-app submenu when detection succeeds with no matches", async () => {
    renderRepoList([], undefined, "workspace-1", []);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    await waitFor(() => {
      expect(screen.queryByRole("menuitem", { name: "workspace.actions.openInExternalApp" })).toBeNull();
    });
  });

  it("falls back to the full workspace context submenu when detection fails", async () => {
    renderRepoList([], undefined, "workspace-1", new Error("boom"));

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const openWorkspaceInMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.openInExternalApp" });
    fireEvent.mouseEnter(openWorkspaceInMenuItem);

    expect(await screen.findByRole("menuitem", { name: "Cursor" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "JetBrains" })).toBeTruthy();
  });

  it("opens workspace root in one external app from hover-expanded workspace context submenu", async () => {
    renderRepoList([], undefined, "workspace-1", ["cursor"]);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const openWorkspaceInMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.openInExternalApp" });
    fireEvent.mouseEnter(openWorkspaceInMenuItem);
    expect(openWorkspaceInMenuItem.className).toContain("Mui-selected");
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

  it("does not show one quick external-app action when no app was used previously", async () => {
    renderRepoList([], undefined, "workspace-1", ["cursor"]);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));

    expect(screen.queryByRole("menuitem", { name: /^workspace\.actions\.openInExternalAppQuick:/ })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "workspace.actions.openInExternalApp" })).toBeTruthy();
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

  it("opens workspace root in one JetBrains IDE from third-level submenu", async () => {
    renderRepoList([], undefined, "workspace-1", ["jetbrains-webstorm"]);

    await waitFor(() => {
      expect(mocked.listDetectedExternalAppIds).toHaveBeenCalled();
    });

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-1"));
    const openWorkspaceInMenuItem = screen.getByRole("menuitem", { name: "workspace.actions.openInExternalApp" });
    fireEvent.mouseEnter(openWorkspaceInMenuItem);
    fireEvent.click(screen.getByRole("menuitem", { name: "WebStorm" }));

    expect(mocked.openEntryInExternalApp).toHaveBeenCalledWith({
      workspaceWorktreePath: "/tmp/worktrees/workspace-1",
      appId: "jetbrains-webstorm",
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
