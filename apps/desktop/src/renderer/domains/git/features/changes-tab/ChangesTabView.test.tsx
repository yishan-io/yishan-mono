// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChangesTabView } from "./ChangesTabView";

type GitChangesResponse = {
  unstaged: Array<{ path: string; kind: string; additions: number; deletions: number }>;
  staged: Array<{ path: string; kind: string; additions: number; deletions: number }>;
  untracked: Array<{ path: string; kind: string; additions: number; deletions: number }>;
};

type WorkspaceStateFixture = {
  selectedWorkspaceId: string;
  workspaces: Array<{
    id: string;
    worktreePath: string;
    sourceBranch: string;
    projectId?: string;
    state?: "active" | "closing" | "error";
  }>;
  projects?: Array<{ id: string; sourceType: string }>;
  gitRefreshVersionByWorktreePath: Record<string, number>;
};

const mocks = vi.hoisted(() => ({
  listGitChanges: vi.fn(),
  readBranchComparisonDiff: vi.fn(),
  readCommitDiff: vi.fn(),
  readDiff: vi.fn(),
  listGitCommitsToTarget: vi.fn(),
  trackGitChanges: vi.fn(),
  revertGitChanges: vi.fn(),
  unstageGitChanges: vi.fn(),
  subscribeWorkspaceGitChanged: vi.fn(
    (_listener: (payload: { workspaceId: string; workspaceWorktreePath: string }) => void) => () => {},
  ),
  openTab: vi.fn(),
  workspaceState: {
    selectedWorkspaceId: "workspace-1",
    workspaces: [
      {
        id: "workspace-1",
        worktreePath: "/tmp/repo",
        sourceBranch: "main",
      },
    ],
    gitRefreshVersionByWorktreePath: {},
  } as WorkspaceStateFixture,
}));

vi.mock("../../../../domains/git/commands/gitCommands", () => ({
  listGitChanges: (...args: unknown[]) => mocks.listGitChanges(...args),
  readBranchComparisonDiff: (...args: unknown[]) => mocks.readBranchComparisonDiff(...args),
  readDiff: (...args: unknown[]) => mocks.readDiff(...args),
  readCommitDiff: (...args: unknown[]) => mocks.readCommitDiff(...args),
  listGitCommitsToTarget: (...args: unknown[]) => mocks.listGitCommitsToTarget(...args),
  getGitAuthorName: vi.fn(),
  trackGitChanges: (...args: unknown[]) => mocks.trackGitChanges(...args),
  revertGitChanges: (...args: unknown[]) => mocks.revertGitChanges(...args),
  unstageGitChanges: (...args: unknown[]) => mocks.unstageGitChanges(...args),
  subscribeWorkspaceGitChanged: (listener: (payload: { workspaceId: string; workspaceWorktreePath: string }) => void) =>
    mocks.subscribeWorkspaceGitChanged(listener),
}));

vi.mock("@renderer/domains/git", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/git")>();
  return { ...actual };
});

vi.mock("../../../../domains/git/state/gitProjectionStore", () => ({
  gitProjectionStore: (selector: (state: { gitRefreshVersionByWorktreePath: Record<string, number> }) => unknown) =>
    selector({
      gitRefreshVersionByWorktreePath:
        (mocks.workspaceState as { gitRefreshVersionByWorktreePath?: Record<string, number> })
          .gitRefreshVersionByWorktreePath ?? {},
    }),
}));

vi.mock("../../../../domains/project/state/projectStore", () => {
  const projectStore = (selector: (state: { projects: unknown[] }) => unknown) =>
    selector({ projects: (mocks.workspaceState as { projects?: unknown[] }).projects ?? [] });
  (projectStore as unknown as { getState: () => { projects: unknown[] } }).getState = () => ({
    projects: (mocks.workspaceState as { projects?: unknown[] }).projects ?? [],
  });
  return { projectStore };
});

vi.mock("../../../../domains/workspace/state/workspaceLookups", async () =>
  (await import("../../../../domains/workspace/state/workspaceLookups.testUtils")).createWorkspaceLookupsMock(
    () => mocks.workspaceState.workspaces as never,
  ),
);
vi.mock("../../../../domains/workspace/state/workspaceStore", () => ({
  workspaceStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ ...mocks.workspaceState, openTab: mocks.openTab }),
}));

vi.mock("@renderer/domains/workbench", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workbench")>();
  const navState = () => ({
    activeProjectId: ((mocks.workspaceState as Record<string, unknown>).selectedProjectId as string) ?? "",
    activeWorkspaceId: ((mocks.workspaceState as Record<string, unknown>).selectedWorkspaceId as string) ?? "",
  });
  const navStore = Object.assign(
    vi.fn((selector: (state: { activeProjectId: string; activeWorkspaceId: string }) => unknown) =>
      selector(navState()),
    ),
    { getState: navState },
  );
  return {
    ...actual,
    workbenchNavigationStore: navStore,
    get openTab() {
      return mocks.openTab;
    },
    get openTabWithContentSeed() {
      return mocks.openTab;
    },
  };
});

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "files.git.unstaged": "Unstaged",
        "files.git.staged": "Staged",
        "files.git.untracked": "Untracked",
        "files.git.changeScope": "Change scope",
      };

      return translations[key] ?? key;
    },
  }),
}));

describe("ChangesTabView", () => {
  beforeEach(() => {
    mocks.workspaceState = {
      selectedWorkspaceId: "workspace-1",
      workspaces: [
        {
          id: "workspace-1",
          worktreePath: "/tmp/repo",
          sourceBranch: "main",
        },
      ],
      gitRefreshVersionByWorktreePath: {},
    };
    mocks.listGitChanges.mockResolvedValue({ unstaged: [], staged: [], untracked: [] });
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "feature/work",
      targetBranch: "main",
      allChangedFiles: [],
      commits: [],
    });
    mocks.trackGitChanges.mockResolvedValue({ ok: true });
    mocks.revertGitChanges.mockResolvedValue({ ok: true });
    mocks.unstageGitChanges.mockResolvedValue({ ok: true });
    mocks.readDiff.mockResolvedValue({ oldContent: "", newContent: "" });
    mocks.readBranchComparisonDiff.mockResolvedValue({ oldContent: "", newContent: "" });
    mocks.readCommitDiff.mockResolvedValue({ oldContent: "", newContent: "" });
    mocks.subscribeWorkspaceGitChanged.mockReset();
    mocks.subscribeWorkspaceGitChanged.mockImplementation(() => () => {});
    mocks.openTab.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("does not load git changes for an error workspace", async () => {
    mocks.workspaceState = {
      ...mocks.workspaceState,
      workspaces: [
        {
          id: "workspace-1",
          worktreePath: "/tmp/missing-worktree",
          sourceBranch: "main",
          state: "error",
        },
      ],
    };

    render(<ChangesTabView />);

    await waitFor(() => {
      expect(mocks.listGitChanges).not.toHaveBeenCalled();
      expect(mocks.listGitCommitsToTarget).not.toHaveBeenCalled();
    });
  });

  it("does not load a commit comparison after the workspace becomes an error workspace", async () => {
    let resolveListGitChanges: ((value: GitChangesResponse) => void) | undefined;
    mocks.listGitChanges.mockImplementation(
      () =>
        new Promise<GitChangesResponse>((resolve) => {
          resolveListGitChanges = resolve;
        }),
    );

    mocks.workspaceState = {
      ...mocks.workspaceState,
      projects: [{ id: "project-1", sourceType: "git" }],
      workspaces: [
        {
          id: "workspace-1",
          worktreePath: "/tmp/repo",
          sourceBranch: "main",
          projectId: "project-1",
        },
      ],
    };

    const rendered = render(<ChangesTabView />);
    await waitFor(() => {
      expect(mocks.listGitChanges).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    });

    mocks.workspaceState = {
      ...mocks.workspaceState,
      workspaces: [
        {
          id: "workspace-1",
          worktreePath: "/tmp/repo",
          sourceBranch: "main",
          projectId: "project-1",
          state: "error",
        },
      ],
    };
    rendered.rerender(<ChangesTabView />);

    await act(async () => {
      resolveListGitChanges?.({ unstaged: [], staged: [], untracked: [] });
      await Promise.resolve();
    });

    expect(mocks.listGitCommitsToTarget).not.toHaveBeenCalled();
  });

  it("shows a progress bar while workspace changes are loading", async () => {
    let resolveListGitChanges: ((value: { unstaged: []; staged: []; untracked: [] }) => void) | undefined;
    mocks.listGitChanges.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveListGitChanges = resolve;
        }),
    );

    render(<ChangesTabView />);

    expect(await screen.findByTestId("changes-tab-loading-progress")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Change scope" })).toBeNull();

    resolveListGitChanges?.({ unstaged: [], staged: [], untracked: [] });

    await waitFor(() => {
      expect(screen.queryByTestId("changes-tab-loading-progress")).toBeNull();
    });
  });

  it("hides workspace switch progress when git changes cannot load during a Git mutation", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.listGitChanges.mockRejectedValueOnce(new Error("index.lock exists"));

    render(<ChangesTabView />);

    expect(await screen.findByTestId("changes-tab-loading-progress")).toBeTruthy();

    await waitFor(() => {
      expect(screen.queryByTestId("changes-tab-loading-progress")).toBeNull();
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to load workspace git changes", expect.any(Error));
  });

  it("keeps the previously loaded change list when a refresh fails transiently", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.listGitChanges.mockReset();
    mocks.listGitChanges
      .mockResolvedValueOnce({
        unstaged: [{ path: "agent-edit.ts", kind: "modified", additions: 1, deletions: 0 }],
        staged: [],
        untracked: [],
      })
      .mockRejectedValueOnce(new Error("index.lock exists"));

    const rendered = render(<ChangesTabView />);
    expect(await screen.findByTestId("changes-file-unstaged-agent-edit.ts")).toBeTruthy();

    // Simulate a watcher-driven refresh bump arriving while git is busy.
    mocks.workspaceState = {
      ...mocks.workspaceState,
      gitRefreshVersionByWorktreePath: { "/tmp/repo": 1 },
    };
    rendered.rerender(<ChangesTabView />);

    await waitFor(() => {
      // >= 2 (not exactly 2): a delayed retry could fire on a stalled CI.
      expect(mocks.listGitChanges.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // The previously loaded list survives the failed refresh instead of being
    // wiped with no retry.
    expect(screen.getByTestId("changes-file-unstaged-agent-edit.ts")).toBeTruthy();
    expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to load workspace git changes", expect.any(Error));
  });

  it("clears the list when a different workspace fails its first load", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.listGitChanges.mockReset();
    mocks.listGitChanges
      .mockResolvedValueOnce({
        unstaged: [{ path: "ws-a.ts", kind: "modified", additions: 1, deletions: 0 }],
        staged: [],
        untracked: [],
      })
      .mockRejectedValueOnce(new Error("index.lock exists"));

    const rendered = render(<ChangesTabView />);
    expect(await screen.findByTestId("changes-file-unstaged-ws-a.ts")).toBeTruthy();

    mocks.workspaceState = {
      selectedWorkspaceId: "workspace-2",
      workspaces: [
        {
          id: "workspace-2",
          worktreePath: "/tmp/repo-2",
          sourceBranch: "main",
        },
      ],
      gitRefreshVersionByWorktreePath: {},
    };
    rendered.rerender(<ChangesTabView />);

    await waitFor(() => {
      expect(mocks.listGitChanges.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Workspace A's files must not leak into workspace B's view.
    expect(screen.queryByTestId("changes-file-unstaged-ws-a.ts")).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to load workspace git changes", expect.any(Error));
  });

  it("retries a failed refresh so transient git failures self-heal", async () => {
    vi.useFakeTimers();
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.listGitChanges.mockReset();
    mocks.listGitChanges.mockRejectedValue(new Error("index.lock exists"));

    render(<ChangesTabView />);

    // First refresh fails; a retry is scheduled.
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.listGitChanges.mock.calls.length).toBeGreaterThanOrEqual(1);

    // Advancing past the retry delay triggers a fresh attempt.
    await act(async () => {
      vi.advanceTimersByTime(5_000);
      await Promise.resolve();
    });
    expect(mocks.listGitChanges.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to load workspace git changes", expect.any(Error));
  });

  it("does not apply a stale workspace response after switching workspaces", async () => {
    let resolveFirstRequest: ((response: GitChangesResponse) => void) | undefined;
    let resolveSecondRequest: ((response: GitChangesResponse) => void) | undefined;
    mocks.listGitChanges
      .mockImplementationOnce(
        () =>
          new Promise<GitChangesResponse>((resolve) => {
            resolveFirstRequest = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<GitChangesResponse>((resolve) => {
            resolveSecondRequest = resolve;
          }),
      );

    const rendered = render(<ChangesTabView />);
    await waitFor(() => {
      expect(mocks.listGitChanges).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    });

    mocks.workspaceState = {
      selectedWorkspaceId: "workspace-2",
      workspaces: [
        {
          id: "workspace-2",
          worktreePath: "/tmp/repo-2",
          sourceBranch: "main",
        },
      ],
      gitRefreshVersionByWorktreePath: {},
    };
    rendered.rerender(<ChangesTabView />);
    await waitFor(() => {
      expect(mocks.listGitChanges).toHaveBeenCalledWith({ workspaceId: "workspace-2" });
    });

    resolveSecondRequest?.({
      unstaged: [{ path: "fresh.ts", kind: "modified", additions: 1, deletions: 0 }],
      staged: [],
      untracked: [],
    });
    expect(await screen.findByTestId("changes-file-unstaged-fresh.ts")).toBeTruthy();

    resolveFirstRequest?.({
      unstaged: [{ path: "stale.ts", kind: "modified", additions: 1, deletions: 0 }],
      staged: [],
      untracked: [],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    await waitFor(() => {
      expect(screen.queryByTestId("changes-file-unstaged-stale.ts")).toBeNull();
    });
    expect(screen.getByTestId("changes-file-unstaged-fresh.ts")).toBeTruthy();
  });

  it("hides workspace switch progress after git changes load even if commits are still loading", async () => {
    let resolveCommits:
      | ((value: { currentBranch: string; targetBranch: string; allChangedFiles: string[]; commits: [] }) => void)
      | undefined;
    mocks.listGitCommitsToTarget.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCommits = resolve;
        }),
    );

    render(<ChangesTabView />);

    expect(await screen.findByTestId("changes-tab-loading-progress")).toBeTruthy();

    await waitFor(() => {
      expect(mocks.listGitChanges).toHaveBeenCalled();
      expect(screen.queryByTestId("changes-tab-loading-progress")).toBeNull();
    });

    resolveCommits?.({
      currentBranch: "feature/work",
      targetBranch: "main",
      allChangedFiles: [],
      commits: [],
    });
  });

  it("loads commit comparison using workspace source branch", async () => {
    render(<ChangesTabView />);

    await waitFor(() => {
      expect(mocks.listGitCommitsToTarget.mock.calls.length).toBeGreaterThan(0);
      expect(mocks.listGitCommitsToTarget).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        targetBranch: "origin/main",
      });
    });
    expect(screen.queryByRole("combobox", { name: "Target branch" })).toBeNull();
  });

  it("opens diff tab when selecting one commit changed file", async () => {
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "feature/work",
      targetBranch: "main",
      allChangedFiles: [{ path: "src/a.ts", status: "M" }],
      commits: [
        {
          hash: "abc123456",
          shortHash: "abc1234",
          authorName: "Pat",
          committedAt: "2026-03-23T08:00:00+00:00",
          subject: "feat: improve flow",
          changedFiles: [{ path: "src/a.ts", status: "M" }],
        },
      ],
    });
    mocks.readCommitDiff.mockResolvedValue({ oldContent: "old", newContent: "new" });

    render(<ChangesTabView />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "abc1234 feat: improve flow" }));
    expect(screen.getByText("Changes in abc1234")).toBeTruthy();
    fireEvent.click(screen.getByText("a.ts"));

    await waitFor(() => {
      expect(mocks.readCommitDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        commitHash: "abc123456",
        relativePath: "src/a.ts",
      });
      expect(mocks.openTab).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        kind: "diff",
        path: "src/a.ts",
        changeKind: "modified",
        additions: 0,
        deletions: 0,
        oldContent: "old",
        newContent: "new",
        diffSource: { kind: "commit", commitHash: "abc123456" },
        temporary: true,
      });
    });
  });

  it("shows aggregate branch-diff files when selecting all commit changes", async () => {
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "feature/work",
      targetBranch: "main",
      allChangedFiles: [
        { path: "src/a.ts", status: "M" },
        { path: "src/b.ts", status: "M" },
        { path: "src/c.ts", status: "M" },
      ],
      commits: [
        {
          hash: "abc123456",
          shortHash: "abc1234",
          authorName: "Pat",
          committedAt: "2026-03-23T08:00:00+00:00",
          subject: "feat: part one",
          changedFiles: [
            { path: "src/a.ts", status: "M" },
            { path: "src/b.ts", status: "M" },
          ],
        },
        {
          hash: "def987654",
          shortHash: "def9876",
          authorName: "Pat",
          committedAt: "2026-03-24T08:00:00+00:00",
          subject: "feat: part two",
          changedFiles: [
            { path: "src/b.ts", status: "M" },
            { path: "src/c.ts", status: "M" },
          ],
        },
      ],
    });

    render(<ChangesTabView />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "All changes (3)" }));

    expect(screen.getByText("Changes in all")).toBeTruthy();
    expect(screen.getByText("a.ts")).toBeTruthy();
    expect(screen.getByText("b.ts")).toBeTruthy();
    expect(screen.getByText("c.ts")).toBeTruthy();

    mocks.readBranchComparisonDiff.mockResolvedValue({ oldContent: "old", newContent: "new" });
    fireEvent.click(screen.getByText("a.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        targetBranch: "origin/main",
        relativePath: "src/a.ts",
      });
      expect(mocks.openTab).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        kind: "diff",
        path: "src/a.ts",
        changeKind: "modified",
        additions: 0,
        deletions: 0,
        oldContent: "old",
        newContent: "new",
        diffSource: { kind: "branch", targetBranch: "origin/main" },
        temporary: true,
      });
    });
  });

  it("falls back to readDiff when branch comparison returns identical content on both sides (uncommitted-only change)", async () => {
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "main",
      targetBranch: "main",
      allChangedFiles: [],
      commits: [],
    });
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "apps/desktop/src/main/ipc.ts", kind: "modified", additions: 3, deletions: 1 }],
      staged: [],
      untracked: [],
    });
    // Branch comparison returns identical content — no committed diff
    const sameContent = "const x = 1;\n";
    mocks.readBranchComparisonDiff.mockResolvedValue({ oldContent: sameContent, newContent: sameContent });
    mocks.readDiff.mockResolvedValue({ oldContent: "old content\n", newContent: "new content\n" });

    render(<ChangesTabView />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "All changes (1)" }));

    fireEvent.click(screen.getByText("ipc.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalled();
      expect(mocks.readDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        relativePath: "apps/desktop/src/main/ipc.ts",
      });
      expect(mocks.openTab).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "apps/desktop/src/main/ipc.ts",
          oldContent: "old content\n",
          newContent: "new content\n",
        }),
      );
    });
  });

  it("falls back to readDiff when branch comparison returns empty content for both sides", async () => {
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "feature/work",
      targetBranch: "main",
      allChangedFiles: [{ path: "src/new.ts", status: "A" }],
      commits: [
        {
          hash: "abc123456",
          shortHash: "abc1234",
          authorName: "Pat",
          committedAt: "2026-03-23T08:00:00+00:00",
          subject: "feat: add file",
          changedFiles: [{ path: "src/new.ts", status: "A" }],
        },
      ],
    });
    // Branch comparison returns empty (file not on target branch, not yet committed)
    mocks.readBranchComparisonDiff.mockResolvedValue({ oldContent: "", newContent: "" });
    mocks.readDiff.mockResolvedValue({ oldContent: "", newContent: "const x = 1;\n" });

    render(<ChangesTabView />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "All changes (1)" }));

    fireEvent.click(screen.getByText("new.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalled();
      expect(mocks.readDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        relativePath: "src/new.ts",
      });
      expect(mocks.openTab).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "src/new.ts",
          newContent: "const x = 1;\n",
        }),
      );
    });
  });

  it("removes commit editor controls from the active changes pane", async () => {
    render(<ChangesTabView />);

    expect(await screen.findByRole("combobox", { name: "Change scope" })).toBeTruthy();
    expect(screen.queryByLabelText("Enter commit message")).toBeNull();
    expect(screen.queryByRole("button", { name: "Commit" })).toBeNull();
  });

  it("normalizes and deduplicates aggregate changed file paths", async () => {
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "feature/work",
      targetBranch: "main",
      allChangedFiles: [
        { path: " src\\a.ts ", status: "M" },
        { path: "src/a.ts", status: "M" },
        { path: "src/b.ts", status: "A" },
        { path: "", status: "M" },
      ],
      commits: [],
    });
    mocks.readBranchComparisonDiff.mockResolvedValue({ oldContent: "old", newContent: "new" });

    render(<ChangesTabView />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "All changes (2)" }));

    expect(screen.getAllByText("a.ts").length).toBe(1);
    expect(screen.getAllByText("b.ts").length).toBe(1);

    fireEvent.click(screen.getByText("a.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        targetBranch: "origin/main",
        relativePath: "src/a.ts",
      });
    });
  });

  it("ignores untracked directory entries with trailing slash", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [],
      staged: [],
      untracked: [{ path: ".openwork/", kind: "added", additions: 0, deletions: 0 }],
    });

    render(<ChangesTabView />);

    await screen.findByTestId("changes-list-root");
    expect(screen.queryByText(".openwork")).toBeNull();
    expect(screen.queryByTestId("changes-file-untracked-.openwork/")).toBeNull();
    expect(screen.queryByTestId("changes-section-untracked")).toBeNull();
  });

  it("maps renamed git entries to renamed status instead of modified", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "src/new-name.ts", kind: "renamed", additions: 0, deletions: 0 }],
      staged: [],
      untracked: [],
    });
    mocks.readDiff.mockResolvedValue({ oldContent: "old", newContent: "new" });

    render(<ChangesTabView />);

    const renamedIndicator = await screen.findByTestId("changes-file-indicator-unstaged-src/new-name.ts");
    expect(renamedIndicator.textContent).toBe("R");

    fireEvent.click(screen.getByText("new-name.ts"));

    await waitFor(() => {
      expect(mocks.openTab).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        kind: "diff",
        path: "src/new-name.ts",
        changeKind: "renamed",
        additions: 0,
        deletions: 0,
        oldContent: "old",
        newContent: "new",
        diffSource: { kind: "workspace" },
        temporary: true,
      });
    });
  });

  it("reconciles unstaged delete + untracked add pairs as renamed", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "src/old-name.ts", kind: "deleted", additions: 0, deletions: 0 }],
      staged: [],
      untracked: [{ path: "src/new-name.ts", kind: "added", additions: 0, deletions: 0 }],
    });

    render(<ChangesTabView />);

    const renamedIndicator = await screen.findByTestId("changes-file-indicator-unstaged-src/new-name.ts");
    expect(renamedIndicator.textContent).toBe("R");
    expect(screen.queryByTestId("changes-file-unstaged-src/old-name.ts")).toBeNull();
    expect(screen.queryByTestId("changes-file-untracked-src/new-name.ts")).toBeNull();
  });

  it("includes uncommitted files in the All changes count and list", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "src/modified.ts", kind: "modified", additions: 3, deletions: 1 }],
      staged: [],
      untracked: [{ path: "src/new.ts", kind: "added", additions: 10, deletions: 0 }],
    });
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "main",
      targetBranch: "main",
      allChangedFiles: [],
      commits: [],
    });

    render(<ChangesTabView />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "All changes (2)" }));

    expect(screen.getByText("Changes in all")).toBeTruthy();
    expect(screen.getByText("modified.ts")).toBeTruthy();
    expect(screen.getByText("new.ts")).toBeTruthy();
    expect(screen.getByTestId("changes-file-indicator-all-commit-files-src/new.ts").textContent).toBe("?");
  });

  it("deduplicates files that appear in both committed and uncommitted changes", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "src/shared.ts", kind: "modified", additions: 1, deletions: 0 }],
      staged: [],
      untracked: [],
    });
    mocks.listGitCommitsToTarget.mockResolvedValue({
      currentBranch: "feature/work",
      targetBranch: "main",
      allChangedFiles: [
        { path: "src/shared.ts", status: "M" },
        { path: "src/other.ts", status: "A" },
      ],
      commits: [],
    });

    render(<ChangesTabView />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "All changes (2)" }));

    expect(screen.getAllByText("shared.ts").length).toBe(1);
    expect(screen.getByText("other.ts")).toBeTruthy();
  });

  it("does not reconcile unrelated delete + add pairs as renamed", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "sample.jsonl", kind: "deleted", additions: 0, deletions: 0 }],
      staged: [],
      untracked: [{ path: ".superset/config.json", kind: "added", additions: 0, deletions: 0 }],
    });

    render(<ChangesTabView />);

    expect(await screen.findByTestId("changes-file-indicator-unstaged-sample.jsonl")).toBeTruthy();
    expect(await screen.findByTestId("changes-file-indicator-untracked-.superset/config.json")).toBeTruthy();
    expect(screen.queryByTestId("changes-file-indicator-unstaged-.superset/config.json")).toBeNull();
  });
});
