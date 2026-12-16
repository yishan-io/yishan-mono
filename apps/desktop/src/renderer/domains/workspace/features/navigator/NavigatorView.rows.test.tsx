// @vitest-environment jsdom

import {
  mocked,
  renderFolderProject,
  renderNavigatorView,
  renderRepoList,
  setupNavigatorTests,
} from "./NavigatorView.testSetup";

// The setup above registers the module mocks, so it must load before these imports.

import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { openCreateWorkspace } from "./popups/navigatorPopupStore";

describe("NavigatorView rows", () => {
  setupNavigatorTests();

  it("shows workspace items when repository is expanded", () => {
    renderRepoList();

    expect(screen.getByText("Workspace 1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "project.actions.collapse" })).toBeTruthy();
  });

  it("renders the workspace name without an inline branch label", () => {
    renderRepoList();

    expect(screen.getByTestId("workspace-name-workspace-1")).toBeTruthy();
    expect(screen.queryByText("feature/repo-fold")).toBeNull();
  });

  it("renders the given change totals beside a workspace row", () => {
    renderRepoList();

    expect(screen.getByTestId("workspace-row-workspace-1").textContent).toContain("totals of workspace-1");
  });

  it("shows create-workspace shortcut in repo add tooltip", async () => {
    renderRepoList();

    fireEvent.mouseOver(screen.getByRole("button", { name: "workspace.actions.add" }));

    expect(await screen.findByText("workspace.actions.add (⌘+N)")).toBeTruthy();
  });

  it("opens create-workspace dialog from the shortcut command", async () => {
    renderRepoList();

    act(() => {
      openCreateWorkspace();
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
      createStepsByWorkspaceId: {},
      selectedProjectId: "repo-1",
      selectedWorkspaceId: "workspace-local-1",
      displayProjectIds: ["repo-1"],
      agentStatusByWorkspaceId: {},
      unreadToneByWorkspaceId: {},
    };
    renderNavigatorView();

    expect(screen.getByTestId("workspace-primary-icon-workspace-local-1")).toBeTruthy();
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

  it("shows a folder project as one selected row, without fold or create actions", () => {
    renderFolderProject();

    const row = screen.getByTestId("project-row-notes");
    expect(row.getAttribute("aria-selected")).toBe("true");
    expect(within(row).queryByRole("button", { name: "project.actions.collapse" })).toBeNull();
    expect(within(row).queryByLabelText("workspace.actions.add")).toBeNull();
    expect(screen.queryByTestId("workspace-row-notes-primary")).toBeNull();
  });

  it("opens the folder project's workspace when its row is clicked", () => {
    renderFolderProject();
    mocked.activateProject.mockClear();

    fireEvent.click(screen.getByText("Notes"));

    expect(mocked.activateWorkspace).toHaveBeenCalledWith({ workspaceId: "notes-primary", projectId: "notes" });
    expect(mocked.activateProject).not.toHaveBeenCalled();
  });

  it("draws a folder project's icon in its color", () => {
    renderFolderProject({ color: "#40A02B" });
    const icon = screen.getByTestId("project-row-icon-notes");
    expect(getComputedStyle(icon).color).toBe("rgb(64, 160, 43)");
  });

  it("shows a folder project's running and unread state on its icon, like any workspace's", () => {
    renderFolderProject();
    mocked.stateRef.current.agentStatusByWorkspaceId = { "notes-primary": "running" };
    cleanup();
    renderNavigatorView();
    expect(screen.getByTestId("workspace-status-running-spinner-notes-primary")).toBeTruthy();

    mocked.stateRef.current.agentStatusByWorkspaceId = {};
    mocked.stateRef.current.unreadToneByWorkspaceId = { "notes-primary": "success" };
    cleanup();
    renderNavigatorView();
    expect(screen.queryByTestId("workspace-status-running-spinner-notes-primary")).toBeNull();
    expect(screen.getByTestId("workspace-status-done-badge-notes-primary")).toBeTruthy();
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

  it.each([
    {
      name: "waiting-input badge over an unread error",
      background: false,
      agent: "waiting_input" as const,
      unread: "error" as const,
      present: "workspace-status-waiting-input-badge-workspace-1",
      absent: ["workspace-status-done-badge-workspace-1", "workspace-status-failed-badge-workspace-1"],
    },
    {
      name: "waiting-input badge over an unread success",
      background: false,
      agent: "waiting_input" as const,
      unread: "success" as const,
      present: "workspace-status-waiting-input-badge-workspace-1",
      absent: ["workspace-status-done-badge-workspace-1", "workspace-status-failed-badge-workspace-1"],
    },
    {
      name: "create spinner over runtime status and unread notifications",
      background: false,
      provisioning: true,
      agent: "running" as const,
      unread: "error" as const,
      present: "workspace-creating-spinner-workspace-1",
      absent: ["workspace-status-running-spinner-workspace-1", "workspace-status-failed-badge-workspace-1"],
    },
    {
      name: "running spinner over unread notification badges",
      background: true,
      agent: "running" as const,
      unread: "success" as const,
      present: "workspace-status-running-spinner-workspace-1",
      absent: ["workspace-status-done-badge-workspace-1", "workspace-status-failed-badge-workspace-1"],
    },
  ])("keeps the $name", ({ background, provisioning, agent, unread, present, absent }) => {
    if (background) {
      renderRepoList([], undefined, "workspace-2");
    } else {
      renderRepoList();
    }
    const existingWorkspace = mocked.stateRef.current.workspaces[0];
    if (!existingWorkspace) {
      throw new Error("Expected seeded workspace");
    }
    if (provisioning) {
      mocked.stateRef.current.workspaces = [{ ...existingWorkspace, status: "provisioning", localPath: "" }];
    }
    mocked.stateRef.current.agentStatusByWorkspaceId = { "workspace-1": agent };
    mocked.stateRef.current.unreadToneByWorkspaceId = { "workspace-1": unread };
    cleanup();
    renderNavigatorView();

    expect(screen.getByTestId(present)).toBeTruthy();
    for (const testId of absent) {
      expect(screen.queryByTestId(testId)).toBeNull();
    }
  });

  it("does not render a create spinner for active workspaces with stale progress entries", () => {
    renderRepoList();
    mocked.stateRef.current.createStepsByWorkspaceId = {
      "workspace-1": [],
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
