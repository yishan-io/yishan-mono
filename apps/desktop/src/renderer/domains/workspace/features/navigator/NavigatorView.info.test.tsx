// @vitest-environment jsdom

import { mocked, renderNavigatorView, renderRepoList, setupNavigatorTests } from "./NavigatorView.testSetup";

// The setup above registers the module mocks, so it must load before these imports.

import { rendererQueryClient } from "@renderer/query/queryClient";
import { act, fireEvent, screen } from "@testing-library/react";
import type { WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import { describe, expect, it, vi } from "vitest";
import { branchQueries } from "../../../git/queries/branchQueries";
import { pullRequestQueries } from "../../../git/queries/pullRequestQueries";

describe("NavigatorView workspace info", () => {
  setupNavigatorTests();

  it("shows workspace info popover on hover and hides it on mouse leave", async () => {
    vi.useFakeTimers();
    renderRepoList();

    fireEvent.mouseEnter(screen.getByTestId("workspace-row-workspace-1"));

    // Wait for the async daemon branch fetch to resolve.
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    const infoPopper = screen.getByTestId("workspace-info-popper");

    expect(infoPopper.textContent).toContain("workspace.info.branch: feature/live-branch");
    expect(infoPopper.textContent).toContain("workspace.info.sourceBranch: main");

    fireEvent.mouseLeave(screen.getByTestId("workspace-row-workspace-1"));
    act(() => {
      vi.advanceTimersByTime(121);
    });

    expect(screen.queryByTestId("workspace-info-popper")).toBeNull();
    vi.useRealTimers();
  });

  it("shows pull request info in workspace popover when one exists", async () => {
    vi.useFakeTimers();
    renderRepoList();
    rendererQueryClient.setQueryData(pullRequestQueries.live("workspace-1").queryKey, {
      number: 42,
      title: "Add PR tracking",
      status: "review",
    } as WorkspacePullRequest);

    fireEvent.mouseEnter(screen.getByTestId("workspace-row-workspace-1"));
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    const infoPopper = screen.getByTestId("workspace-info-popper");
    expect(infoPopper.textContent).toContain("workspace.pr.tab");
    expect(infoPopper.textContent).toContain("#42 Add PR tracking");
    vi.useRealTimers();
  });

  it("keeps workspace info popover open when cursor moves into it", async () => {
    vi.useFakeTimers();
    renderRepoList();

    const workspaceRow = screen.getByTestId("workspace-row-workspace-1");
    fireEvent.mouseEnter(workspaceRow);

    // Wait for the async daemon branch fetch to resolve.
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    fireEvent.mouseLeave(workspaceRow);

    const infoPopper = screen.getByTestId("workspace-info-popper");
    act(() => {
      vi.advanceTimersByTime(60);
    });
    fireEvent.mouseEnter(infoPopper);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(infoPopper.textContent).toContain("workspace.info.branch: feature/live-branch");
    expect(infoPopper.textContent).toContain("workspace.info.sourceBranch: main");

    fireEvent.mouseLeave(infoPopper);
    act(() => {
      vi.advanceTimersByTime(121);
    });
    expect(screen.queryByTestId("workspace-info-popper")).toBeNull();
    vi.useRealTimers();
  });

  it("revalidates a stale cached branch when hovering a primary workspace", async () => {
    vi.useFakeTimers();
    mocked.inspectGit.mockResolvedValueOnce({ currentBranch: "feature/new" });
    mocked.stateRef.current = {
      ...mocked.stateRef.current,
      projects: [
        {
          id: "repo-1",
          name: "Repo 1",
          workspaces: [
            { id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/worktrees/workspace-1" },
          ],
          icon: "folder",
          color: "#111111",
        },
      ],
      workspaces: [
        {
          id: "workspace-1",
          kind: "primary",
          projectId: "repo-1",
          name: "Workspace 1",
          sourceBranch: "main",
          branch: "main",
          localPath: "/tmp/worktrees/workspace-1",
        },
      ],
      selectedProjectId: "repo-1",
      selectedWorkspaceId: "workspace-1",
      displayProjectIds: ["repo-1"],
    };

    rendererQueryClient.setQueryData(branchQueries.current("workspace-1").queryKey, "feature/old");
    renderNavigatorView();

    fireEvent.mouseEnter(screen.getByTestId("workspace-row-workspace-1"));

    const initialInfoPopper = screen.getByTestId("workspace-info-popper");
    expect(initialInfoPopper.textContent).toContain("workspace.info.branch: feature/old");

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    const infoPopper = screen.getByTestId("workspace-info-popper");
    expect(mocked.inspectGit).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    expect(infoPopper.textContent).toContain("workspace.info.branch: feature/new");
    expect(infoPopper.textContent).not.toContain("workspace.info.sourceBranch:");
    vi.useRealTimers();
  });

  it("does not show source branch for primary workspace", async () => {
    vi.useFakeTimers();
    mocked.inspectGit.mockResolvedValueOnce({
      currentBranch: "feature/live-branch",
    });
    mocked.stateRef.current = {
      ...mocked.stateRef.current,
      projects: [
        {
          id: "repo-1",
          name: "Repo 1",
          workspaces: [
            { id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/worktrees/workspace-1" },
          ],
          icon: "folder",
          color: "#111111",
        },
      ],
      workspaces: [
        {
          id: "workspace-1",
          kind: "primary",
          projectId: "repo-1",
          name: "Workspace 1",
          sourceBranch: "main",
          branch: "main",
          localPath: "/tmp/worktrees/workspace-1",
        },
      ],
      selectedProjectId: "repo-1",
      selectedWorkspaceId: "workspace-1",
      displayProjectIds: ["repo-1"],
    };

    renderNavigatorView();

    fireEvent.mouseEnter(screen.getByTestId("workspace-row-workspace-1"));
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    const infoPopper = screen.getByTestId("workspace-info-popper");
    expect(infoPopper.textContent).toContain("workspace.info.branch: feature/live-branch");
    expect(infoPopper.textContent).not.toContain("workspace.info.sourceBranch:");
    vi.useRealTimers();
  });

  it("does not show source branch for primary workspace even on main branch", async () => {
    vi.useFakeTimers();
    mocked.inspectGit.mockResolvedValueOnce({ currentBranch: "main" });
    mocked.stateRef.current = {
      ...mocked.stateRef.current,
      projects: [
        {
          id: "repo-1",
          name: "Repo 1",
          workspaces: [
            { id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/worktrees/workspace-1" },
          ],
          icon: "folder",
          color: "#111111",
        },
      ],
      workspaces: [
        {
          id: "workspace-1",
          kind: "primary",
          projectId: "repo-1",
          name: "Workspace 1",
          sourceBranch: "",
          branch: "main",
          localPath: "/tmp/worktrees/workspace-1",
        },
      ],
      selectedProjectId: "repo-1",
      selectedWorkspaceId: "workspace-1",
      displayProjectIds: ["repo-1"],
    };
    renderNavigatorView();

    fireEvent.mouseEnter(screen.getByTestId("workspace-row-workspace-1"));
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    const infoPopper = screen.getByTestId("workspace-info-popper");
    expect(infoPopper.textContent).toContain("workspace.info.branch: main");
    expect(infoPopper.textContent).not.toContain("workspace.info.sourceBranch:");
    vi.useRealTimers();
  });
});
