// @vitest-environment jsdom

import {
  mocked,
  renderGitInfo,
  renderNavigatorView,
  renderRepoList,
  setupNavigatorTests,
} from "./NavigatorView.testSetup";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { inspectGitRepository } from "../../../git/commands/gitCommands";
import { NavigatorView } from "./NavigatorView";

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
    const view = renderRepoList();
    mocked.stateRef.current.pullRequestByWorkspaceId = {
      "workspace-1": {
        number: 42,
        title: "Add PR tracking",
        status: "review",
      },
    };
    view.rerender(<NavigatorView renderGitInfo={renderGitInfo} />);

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
    vi.mocked(inspectGitRepository).mockResolvedValueOnce({ isGitRepository: true, currentBranch: "feature/new" });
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
      pullRequestByWorkspaceId: {},
      currentBranchByWorkspaceId: { "workspace-1": "feature/old" },
      setWorkspaceCurrentBranch: mocked.setWorkspaceCurrentBranch,
      changeTotalsByWorkspaceId: {},
    };

    const view = renderNavigatorView();

    fireEvent.mouseEnter(screen.getByTestId("workspace-row-workspace-1"));

    const initialInfoPopper = screen.getByTestId("workspace-info-popper");
    expect(initialInfoPopper.textContent).toContain("workspace.info.branch: feature/old");

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <NavigatorView renderGitInfo={renderGitInfo} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const infoPopper = screen.getByTestId("workspace-info-popper");
    expect(vi.mocked(inspectGitRepository)).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    expect(infoPopper.textContent).toContain("workspace.info.branch: feature/new");
    expect(infoPopper.textContent).not.toContain("workspace.info.sourceBranch:");
    vi.useRealTimers();
  });

  it("does not show source branch for primary workspace", async () => {
    vi.useFakeTimers();
    vi.mocked(inspectGitRepository).mockResolvedValueOnce({
      isGitRepository: true,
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
      pullRequestByWorkspaceId: {},
      currentBranchByWorkspaceId: { "workspace-1": "feature/live-branch" },
      changeTotalsByWorkspaceId: {},
      setWorkspaceCurrentBranch: mocked.setWorkspaceCurrentBranch,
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
    vi.mocked(inspectGitRepository).mockResolvedValueOnce({ isGitRepository: true, currentBranch: "main" });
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
      pullRequestByWorkspaceId: {},
      currentBranchByWorkspaceId: {},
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
