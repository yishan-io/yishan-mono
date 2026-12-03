// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { toastStore } from "@renderer/toast/toastStore";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changeQueries } from "../../queries/changeQueries";
import { diffSessionStore } from "../../state/diffSessionStore";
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
    localPath: string;
    sourceBranch: string;
    projectId?: string;
    state?: "active" | "closing" | "error";
  }>;
  projects?: Array<{ id: string; sourceType: string }>;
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
  workspaceState: {
    selectedWorkspaceId: "workspace-1",
    workspaces: [
      {
        id: "workspace-1",
        localPath: "/tmp/repo",
        sourceBranch: "main",
      },
    ],
  } as WorkspaceStateFixture,
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "git.listChanges": (...args: unknown[]) => mocks.listGitChanges(...args),
    "git.branchDiff": (...args: unknown[]) => mocks.readBranchComparisonDiff(...args),
    "git.commitDiff": (...args: unknown[]) => mocks.readCommitDiff(...args),
    "git.commitsToTarget": (...args: unknown[]) => mocks.listGitCommitsToTarget(...args),
    "git.track": (...args: unknown[]) => mocks.trackGitChanges(...args),
    "git.revert": (...args: unknown[]) => mocks.revertGitChanges(...args),
    "git.unstage": (...args: unknown[]) => mocks.unstageGitChanges(...args),
    "file.diff": (...args: unknown[]) => mocks.readDiff(...args),
  });
});

vi.mock("../../../workspace/queries/workspaceLookups", async () =>
  (await import("../../../workspace/queries/lookupsMock.testUtils")).createWorkspaceLookupsMock(
    () => mocks.workspaceState.workspaces as never,
  ),
);
vi.mock("@renderer/domains/workspace/state/workspaceStore", () => {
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
  return { workspaceStore: navStore };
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

const View = () => (
  <QueryClientProvider client={rendererQueryClient}>
    <ChangesTabView />
  </QueryClientProvider>
);

const openSessions = () => Object.values(diffSessionStore.getState().sessions);

describe("ChangesTabView", () => {
  beforeEach(() => {
    mocks.workspaceState = {
      selectedWorkspaceId: "workspace-1",
      workspaces: [
        {
          id: "workspace-1",
          localPath: "/tmp/repo",
          sourceBranch: "main",
        },
      ],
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
    diffSessionStore.setState({ sessions: {} });
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("does not load git changes for an error workspace", async () => {
    mocks.workspaceState = {
      ...mocks.workspaceState,
      workspaces: [
        {
          id: "workspace-1",
          localPath: "/tmp/missing-worktree",
          sourceBranch: "main",
          state: "error",
        },
      ],
    };

    render(<View />);

    await waitFor(() => {
      expect(mocks.listGitChanges).not.toHaveBeenCalled();
      expect(mocks.listGitCommitsToTarget).not.toHaveBeenCalled();
    });
  });

  it("shows a progress bar while workspace changes are loading", async () => {
    let resolveListGitChanges: ((value: { unstaged: []; staged: []; untracked: [] }) => void) | undefined;
    mocks.listGitChanges.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveListGitChanges = resolve;
        }),
    );

    render(<View />);

    expect(await screen.findByTestId("changes-tab-loading-progress")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Change scope" })).toBeNull();

    resolveListGitChanges?.({ unstaged: [], staged: [], untracked: [] });

    await waitFor(() => {
      expect(screen.queryByTestId("changes-tab-loading-progress")).toBeNull();
    });
  });

  it("keeps the list when a later read fails, trying again before it reports the failure", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.listGitChanges.mockReset().mockResolvedValueOnce({
      unstaged: [{ path: "agent-edit.ts", kind: "modified", additions: 1, deletions: 0 }],
      staged: [],
      untracked: [],
    });
    render(<View />);
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByTestId("changes-file-unstaged-agent-edit.ts")).toBeTruthy();

    mocks.listGitChanges.mockClear().mockRejectedValue(new Error("index.lock exists"));
    void rendererQueryClient.invalidateQueries({ queryKey: changeQueries.key("workspace-1") });
    await act(() => vi.advanceTimersByTimeAsync(14_000));
    expect(mocks.listGitChanges).toHaveBeenCalledTimes(3);
    expect(toastStore.getState().queue).toEqual([]);

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(mocks.listGitChanges).toHaveBeenCalledTimes(4);
    expect(toastStore.getState().queue).toMatchObject([{ title: "files.git.loadChangesFailed" }]);
    expect(screen.getByTestId("changes-file-unstaged-agent-edit.ts")).toBeTruthy();
  });

  it("shows an empty list while a failed first read is tried again", async () => {
    vi.useFakeTimers();
    mocks.listGitChanges.mockRejectedValueOnce(new Error("index.lock exists"));

    render(<View />);
    expect(screen.getByTestId("changes-tab-loading-progress")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(10));

    expect(screen.queryByTestId("changes-tab-loading-progress")).toBeNull();
    expect(screen.getByTestId("changes-list-root")).toBeTruthy();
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

    const rendered = render(<View />);
    await waitFor(() => {
      expect(mocks.listGitChanges).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    });

    mocks.workspaceState = {
      selectedWorkspaceId: "workspace-2",
      workspaces: [
        {
          id: "workspace-2",
          localPath: "/tmp/repo-2",
          sourceBranch: "main",
        },
      ],
    };
    rendered.rerender(<View />);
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

    render(<View />);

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
    render(<View />);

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

    render(<View />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "abc1234 feat: improve flow" }));
    expect(screen.getByText("files.git.changesIn")).toBeTruthy();
    fireEvent.click(screen.getByText("a.ts"));

    await waitFor(() => {
      expect(mocks.readCommitDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        commitHash: "abc123456",
        path: "src/a.ts",
      });
      expect(openSessions()).toMatchObject([
        {
          workspaceId: "workspace-1",
          path: "src/a.ts",
          oldContent: "old",
          newContent: "new",
          source: { kind: "commit", commitHash: "abc123456" },
          isPreview: true,
        },
      ]);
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

    render(<View />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "files.git.allChanges (3)" }));

    expect(screen.getByText("files.git.changesInAll")).toBeTruthy();
    expect(screen.getByText("a.ts")).toBeTruthy();
    expect(screen.getByText("b.ts")).toBeTruthy();
    expect(screen.getByText("c.ts")).toBeTruthy();

    mocks.readBranchComparisonDiff.mockResolvedValue({ oldContent: "old", newContent: "new" });
    fireEvent.click(screen.getByText("a.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        targetBranch: "origin/main",
        path: "src/a.ts",
      });
      expect(openSessions()).toMatchObject([
        {
          workspaceId: "workspace-1",
          path: "src/a.ts",
          oldContent: "old",
          newContent: "new",
          source: { kind: "branch", targetBranch: "origin/main" },
          isPreview: true,
        },
      ]);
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

    render(<View />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "files.git.allChanges (1)" }));

    fireEvent.click(screen.getByText("ipc.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalled();
      expect(mocks.readDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        path: "apps/desktop/src/main/ipc.ts",
      });
      expect(openSessions()).toMatchObject([
        {
          path: "apps/desktop/src/main/ipc.ts",
          oldContent: "old content\n",
          newContent: "new content\n",
        },
      ]);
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

    render(<View />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "files.git.allChanges (1)" }));

    fireEvent.click(screen.getByText("new.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalled();
      expect(mocks.readDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        path: "src/new.ts",
      });
      expect(openSessions()).toMatchObject([
        {
          path: "src/new.ts",
          newContent: "const x = 1;\n",
        },
      ]);
    });
  });

  it("removes commit editor controls from the active changes pane", async () => {
    render(<View />);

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

    render(<View />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "files.git.allChanges (2)" }));

    expect(screen.getAllByText("a.ts").length).toBe(1);
    expect(screen.getAllByText("b.ts").length).toBe(1);

    fireEvent.click(screen.getByText("a.ts"));

    await waitFor(() => {
      expect(mocks.readBranchComparisonDiff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        targetBranch: "origin/main",
        path: "src/a.ts",
      });
    });
  });

  it("ignores untracked directory entries with trailing slash", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [],
      staged: [],
      untracked: [{ path: ".openwork/", kind: "added", additions: 0, deletions: 0 }],
    });

    render(<View />);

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

    render(<View />);

    const renamedIndicator = await screen.findByTestId("changes-file-indicator-unstaged-src/new-name.ts");
    expect(renamedIndicator.textContent).toBe("R");

    fireEvent.click(screen.getByText("new-name.ts"));

    await waitFor(() => {
      expect(openSessions()).toMatchObject([
        {
          workspaceId: "workspace-1",
          path: "src/new-name.ts",
          oldContent: "old",
          newContent: "new",
          source: { kind: "workspace" },
          isPreview: true,
        },
      ]);
    });
  });

  it("reconciles unstaged delete + untracked add pairs as renamed", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "src/old-name.ts", kind: "deleted", additions: 0, deletions: 0 }],
      staged: [],
      untracked: [{ path: "src/new-name.ts", kind: "added", additions: 0, deletions: 0 }],
    });

    render(<View />);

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

    render(<View />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "files.git.allChanges (2)" }));

    expect(screen.getByText("files.git.changesInAll")).toBeTruthy();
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

    render(<View />);

    const scopeInput = await screen.findByRole("combobox", { name: "Change scope" });
    fireEvent.mouseDown(scopeInput);
    fireEvent.click(await screen.findByRole("option", { name: "files.git.allChanges (2)" }));

    expect(screen.getAllByText("shared.ts").length).toBe(1);
    expect(screen.getByText("other.ts")).toBeTruthy();
  });

  it("does not reconcile unrelated delete + add pairs as renamed", async () => {
    mocks.listGitChanges.mockResolvedValue({
      unstaged: [{ path: "sample.jsonl", kind: "deleted", additions: 0, deletions: 0 }],
      staged: [],
      untracked: [{ path: ".superset/config.json", kind: "added", additions: 0, deletions: 0 }],
    });

    render(<View />);

    expect(await screen.findByTestId("changes-file-indicator-unstaged-sample.jsonl")).toBeTruthy();
    expect(await screen.findByTestId("changes-file-indicator-untracked-.superset/config.json")).toBeTruthy();
    expect(screen.queryByTestId("changes-file-indicator-unstaged-.superset/config.json")).toBeNull();
  });
});
