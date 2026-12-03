// @vitest-environment jsdom

import {
  mocked,
  renderFolderList,
  renderNavigatorView,
  renderRepoList,
  setupNavigatorTests,
} from "./NavigatorView.testSetup";

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { openCreateWorkspaceDialog } from "./popups/navigatorPopupStore";

describe("NavigatorView rows", () => {
  setupNavigatorTests();

  it("shows workspace items when repository is expanded", () => {
    renderRepoList();

    expect(screen.getByText("Workspace 1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "project.actions.collapse" })).toBeTruthy();
  });

  it("renders workspace name as one truncated line without inline branch label", () => {
    renderRepoList();

    const workspaceName = screen.getByTestId("workspace-name-workspace-1");
    expect(workspaceName.className).toContain("MuiTypography-noWrap");
    expect(screen.queryByText("feature/repo-fold")).toBeNull();
  });

  it("renders workspace git change totals beside workspace row", () => {
    renderRepoList();

    const totals = screen.getByTestId("workspace-change-totals-workspace-1");
    expect(totals.textContent).toContain("+12");
    expect(totals.textContent).toContain("-4");
  });

  it("does not render workspace git totals when no totals are cached", () => {
    mocked.stateRef.current = {
      ...mocked.stateRef.current,
      projects: [
        {
          id: "repo-1",
          name: "Repo 1",
          workspaces: [{ id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/repo-1" }],
          icon: "folder",
          color: "#111111",
        },
      ],
      workspaces: [
        {
          id: "workspace-1",
          projectId: "repo-1",
          name: "Workspace 1",
          sourceBranch: "main",
          branch: "feature/repo-fold",
          localPath: "/tmp/worktrees/workspace-1",
        },
      ],
      selectedProjectId: "repo-1",
      selectedWorkspaceId: "workspace-1",
      displayProjectIds: ["repo-1"],
      pullRequestByWorkspaceId: {},
      currentBranchByWorkspaceId: {},
      changeTotalsByWorkspaceId: {},
      setWorkspaceCurrentBranch: mocked.setWorkspaceCurrentBranch,
    };

    renderNavigatorView();

    expect(screen.queryByTestId("workspace-change-totals-workspace-1")).toBeNull();
  });

  it("shows create-workspace shortcut in repo add tooltip", async () => {
    renderRepoList();

    fireEvent.mouseOver(screen.getByRole("button", { name: "workspace.actions.add" }));

    expect(await screen.findByText("workspace.actions.add (⌘+N)")).toBeTruthy();
  });

  it("opens create-workspace dialog from the shortcut command", async () => {
    renderRepoList();

    act(() => {
      openCreateWorkspaceDialog();
    });

    expect(await screen.findByTestId("create-workspace-dialog")).toBeTruthy();
  });

  it("renders local workspace rows with a computer icon and no delete action", () => {
    mocked.stateRef.current = {
      projects: [
        {
          id: "repo-1",
          name: "Repo 1",
          workspaces: [{ id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/repo-1" }],
          icon: "folder",
          color: "#111111",
        },
      ],
      workspaces: [
        {
          id: "workspace-local-1",
          projectId: "repo-1",
          name: "local",
          sourceBranch: "main",
          branch: "main",
          localPath: "/tmp/repo-1",
          kind: "primary",
        },
      ],
      progressByWorkspaceId: {},
      selectedProjectId: "repo-1",
      selectedWorkspaceId: "workspace-local-1",
      displayProjectIds: ["repo-1"],
      lastUsedExternalAppId: undefined,
      pullRequestByWorkspaceId: {},
      currentBranchByWorkspaceId: {},
      setWorkspaceCurrentBranch: mocked.setWorkspaceCurrentBranch,
      changeTotalsByWorkspaceId: {
        "workspace-local-1": { additions: 2, deletions: 1 },
      },
      setLastUsedExternalAppId: mocked.setLastUsedExternalAppId,
      agentStatusByWorkspaceId: {},
      unreadToneByWorkspaceId: {},
    };
    renderNavigatorView();

    expect(screen.getByTestId("workspace-kind-local-workspace-local-1")).toBeTruthy();
    expect(screen.queryByTestId("workspace-actions-workspace-local-1")).toBeNull();

    fireEvent.contextMenu(screen.getByTestId("workspace-row-workspace-local-1"));
    expect(screen.queryByRole("menuitem", { name: "workspace.actions.rename" })).toBeNull();
  });

  it("hides workspace items when repository is folded and exposes expand action", () => {
    renderRepoList(["repo-1"]);

    expect(screen.queryByText("Workspace 1")).toBeNull();
    expect(screen.getByRole("button", { name: "project.actions.expand" })).toBeTruthy();
  });

  it("toggles repository fold without selecting repository", () => {
    renderRepoList();

    mocked.activateProject.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "project.actions.collapse" }));

    expect(screen.queryByText("Workspace 1")).toBeNull();
    expect(mocked.activateProject).not.toHaveBeenCalled();
  });

  it("folds the Local Folders group to hide folder children", () => {
    renderFolderList();

    // The group renders expanded with folder children visible.
    expect(screen.getByText("My Folder")).toBeTruthy();
    const collapseButton = screen.getByRole("button", { name: "project.actions.collapse" });
    expect(collapseButton).toBeTruthy();

    fireEvent.click(collapseButton);

    // Folding the group hides the folder child rows.
    expect(screen.queryByText("My Folder")).toBeNull();
  });

  it("does not select a project when the Local Folders group row is clicked", () => {
    renderFolderList();
    mocked.activateProject.mockClear();

    fireEvent.click(screen.getByText("project.list.localFolders"));

    // Clicking the group only folds/unfolds it; no project selection occurs.
    expect(mocked.activateProject).not.toHaveBeenCalled();
  });

  it("opens create workspace dialog from repo action", () => {
    renderRepoList();

    fireEvent.click(screen.getByRole("button", { name: "workspace.actions.add" }));

    expect(screen.getByTestId("create-workspace-dialog")).toBeTruthy();
  });

  it("renders running spinner when workspace status is running", () => {
    renderRepoList();
    mocked.stateRef.current.agentStatusByWorkspaceId = { "workspace-1": "running" };
    cleanup();
    renderNavigatorView();
    expect(screen.getByTestId("workspace-status-running-spinner-workspace-1")).toBeTruthy();
  });

  it("renders waiting-input dot when workspace status is waiting_input", () => {
    renderRepoList();
    mocked.stateRef.current.agentStatusByWorkspaceId = { "workspace-1": "waiting_input" };
    cleanup();
    renderNavigatorView();
    expect(screen.getByTestId("workspace-status-waiting-input-badge-workspace-1")).toBeTruthy();
  });

  it.each(["error", "success"] as const)(
    "keeps the waiting-input badge when the workspace also has an unread %s notification",
    (unreadTone) => {
      renderRepoList();
      mocked.stateRef.current.agentStatusByWorkspaceId = { "workspace-1": "waiting_input" };
      mocked.stateRef.current.unreadToneByWorkspaceId = { "workspace-1": unreadTone };
      cleanup();
      renderNavigatorView();

      expect(screen.getByTestId("workspace-status-waiting-input-badge-workspace-1")).toBeTruthy();
      expect(screen.queryByTestId("workspace-status-done-badge-workspace-1")).toBeNull();
      expect(screen.queryByTestId("workspace-status-failed-badge-workspace-1")).toBeNull();
    },
  );

  it("renders no indicator when workspace has no active runtime status and no unread notifications", () => {
    renderRepoList();
    cleanup();
    renderNavigatorView();
    expect(screen.queryByTestId("workspace-status-running-spinner-workspace-1")).toBeNull();
    expect(screen.queryByTestId("workspace-status-waiting-input-badge-workspace-1")).toBeNull();
    expect(screen.queryByTestId("workspace-status-done-badge-workspace-1")).toBeNull();
    expect(screen.queryByTestId("workspace-status-failed-badge-workspace-1")).toBeNull();
  });

  it("renders a create spinner for provisioning workspaces from the snapshot", () => {
    renderRepoList();
    const existingWorkspace = mocked.stateRef.current.workspaces[0];
    if (!existingWorkspace) {
      throw new Error("Expected seeded workspace");
    }

    mocked.stateRef.current.workspaces = [
      {
        ...existingWorkspace,
        status: "provisioning",
        localPath: "",
      },
    ];
    cleanup();
    renderNavigatorView();
    expect(screen.getByTestId("workspace-creating-spinner-workspace-1")).toBeTruthy();
  });

  it("keeps the create spinner ahead of runtime and unread notifications", () => {
    renderRepoList();
    const existingWorkspace = mocked.stateRef.current.workspaces[0];
    if (!existingWorkspace) {
      throw new Error("Expected seeded workspace");
    }

    mocked.stateRef.current.workspaces = [{ ...existingWorkspace, status: "provisioning", localPath: "" }];
    mocked.stateRef.current.agentStatusByWorkspaceId = { "workspace-1": "running" };
    mocked.stateRef.current.unreadToneByWorkspaceId = { "workspace-1": "error" };
    cleanup();
    renderNavigatorView();

    expect(screen.getByTestId("workspace-creating-spinner-workspace-1")).toBeTruthy();
    expect(screen.queryByTestId("workspace-status-running-spinner-workspace-1")).toBeNull();
    expect(screen.queryByTestId("workspace-status-failed-badge-workspace-1")).toBeNull();
  });

  it("keeps the running spinner ahead of unread notification badges", () => {
    renderRepoList([], undefined, "workspace-2");
    mocked.stateRef.current.agentStatusByWorkspaceId = { "workspace-1": "running" };
    mocked.stateRef.current.unreadToneByWorkspaceId = { "workspace-1": "success" };
    cleanup();
    renderNavigatorView();

    expect(screen.getByTestId("workspace-status-running-spinner-workspace-1")).toBeTruthy();
    expect(screen.queryByTestId("workspace-status-done-badge-workspace-1")).toBeNull();
    expect(screen.queryByTestId("workspace-status-failed-badge-workspace-1")).toBeNull();
  });

  it("does not render a create spinner for active workspaces with stale progress entries", () => {
    renderRepoList();
    mocked.stateRef.current.progressByWorkspaceId = {
      "workspace-1": { isComplete: false },
    };
    cleanup();
    renderNavigatorView();
    expect(screen.queryByTestId("workspace-creating-spinner-workspace-1")).toBeNull();
  });

  it("renders done indicator for background workspace notifications", () => {
    renderRepoList([], undefined, "workspace-2");
    mocked.stateRef.current.unreadToneByWorkspaceId = { "workspace-1": "success" };
    cleanup();
    renderNavigatorView();

    const doneBadge = screen.getByTestId("workspace-status-done-badge-workspace-1");
    expect(doneBadge).toBeTruthy();
  });

  it("renders failed indicator for background workspace notifications", () => {
    renderRepoList([], undefined, "workspace-2");
    mocked.stateRef.current.unreadToneByWorkspaceId = { "workspace-1": "error" };
    cleanup();
    renderNavigatorView();

    const failedBadge = screen.getByTestId("workspace-status-failed-badge-workspace-1");
    expect(failedBadge).toBeTruthy();
  });
});
