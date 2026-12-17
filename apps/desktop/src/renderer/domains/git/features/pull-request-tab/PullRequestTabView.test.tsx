// @vitest-environment jsdom

import { AgentChatComposerContext } from "@renderer/app/contracts/agentChat";
import { workspaceStore } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { GitPrMergeParams, WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type PullRequestRecord, pullRequestQueries } from "../../queries/pullRequestQueries";
import { getCheckStatePresentation } from "./PullRequestStatus";
import { PullRequestTabView } from "./PullRequestTabView";

const mocked = vi.hoisted(() => ({
  openLink: vi.fn(),
  mergePullRequest: vi.fn(),
  closePullRequest: vi.fn(),
  refreshWorkspacePullRequest: vi.fn(async (_input: unknown): Promise<object> => ({})),
  listPullRequests: vi.fn(async (): Promise<object> => ({ pullRequests: [] })),
  feedback: vi.fn(async (_params: unknown): Promise<object> => ({ prompt: "Failed checks on #42" })),
  handOff: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/domains/browser", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/browser")>();
  return {
    ...actual,
    openLink: (options: { url: string }) => mocked.openLink(options),
  };
});

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "workspace.refreshPullRequest": (options: unknown) => mocked.refreshWorkspacePullRequest(options),
    "workspace.listPullRequests": () => mocked.listPullRequests(),
    "workspace.getPullRequest": async () => ({}),
    "git.prMerge": (options: GitPrMergeParams) => mocked.mergePullRequest(options),
    "git.prClose": (options: { workspaceId: string; prNumber: number }) => mocked.closePullRequest(options),
    "workspace.readPullRequestFeedback": (params: unknown) => mocked.feedback(params),
  });
});

const liveKey = (workspaceId: string) => pullRequestQueries.live(workspaceId).queryKey;

/** The live pull request the daemon last reported for workspace-1. */
function setLivePullRequest(pullRequest: WorkspacePullRequest) {
  rendererQueryClient.setQueryData(liveKey("workspace-1"), pullRequest);
}

function renderView() {
  return render(
    <QueryClientProvider client={rendererQueryClient}>
      <AgentChatComposerContext.Provider value={{ attach: () => "", handOff: mocked.handOff }}>
        <PullRequestTabView />
      </AgentChatComposerContext.Provider>
    </QueryClientProvider>,
  );
}

function setupSelectedWorkspace() {
  workspaceStore.setState({
    activeWorkspaceId: "workspace-1",
  });

  seedWorkspaces([{ id: "workspace-1", localPath: "/tmp/workspace-1" } as never]);
}

function buildHistoricalPullRequest(
  overrides: Partial<PullRequestRecord> & Pick<PullRequestRecord, "id" | "prId" | "state">,
): PullRequestRecord {
  return {
    id: overrides.id,
    workspaceId: "workspace-1",
    nameWithOwner: overrides.nameWithOwner ?? "acme/repo",
    prId: overrides.prId,
    title: overrides.title ?? null,
    url: overrides.url ?? null,
    branch: overrides.branch ?? null,
    baseBranch: overrides.baseBranch ?? null,
    state: overrides.state,
    metadata: overrides.metadata ?? null,
    source: overrides.source ?? "branch",
    originTabId: overrides.originTabId ?? null,
    originSessionId: overrides.originSessionId ?? null,
    detectedAt: overrides.detectedAt ?? "2024-01-01T00:00:00.000Z",
    resolvedAt: overrides.resolvedAt ?? null,
    untrackedAt: overrides.untrackedAt ?? null,
  };
}

afterEach(() => {
  cleanup();
  mocked.openLink.mockReset();
  mocked.mergePullRequest.mockReset();
  mocked.closePullRequest.mockReset();
  mocked.refreshWorkspacePullRequest.mockReset().mockResolvedValue({});
  mocked.listPullRequests.mockReset().mockResolvedValue({ pullRequests: [] });
  mocked.feedback.mockClear();
  mocked.handOff.mockClear();
  rendererQueryClient.clear();
});

describe("PullRequestTabView", () => {
  it("renders empty state when no PR exists", async () => {
    setupSelectedWorkspace();

    renderView();

    expect(await screen.findByText("workspace.pr.empty")).toBeTruthy();
    expect(screen.getByRole("button", { name: "workspace.pr.refresh" })).toBeTruthy();
  });

  it("refreshes daemon PR state from the empty state button", async () => {
    setupSelectedWorkspace();
    renderView();

    const refreshButton = await screen.findByRole("button", { name: "workspace.pr.refresh" });
    mocked.refreshWorkspacePullRequest.mockClear();
    fireEvent.click(refreshButton);

    await waitFor(() =>
      expect(mocked.refreshWorkspacePullRequest).toHaveBeenCalledWith({ workspaceId: "workspace-1" }),
    );
  });

  it("renders PR checks and deployments", async () => {
    setupSelectedWorkspace();
    setLivePullRequest({
      number: 42,
      title: "Add PR tab",
      status: "review",
      reviewDecision: "APPROVED",
      branch: "feature/pr-tab",
      baseBranch: "main",
      url: "https://github.com/acme/repo/pull/42",
      checks: [
        {
          name: "CI",
          workflow: "build",
          state: "SUCCESS",
          description: "All good",
          url: "https://ci.example.com/run/42",
        },
        {
          name: "Unit tests",
          workflow: "test",
          state: "FAILURE",
          description: "A test failed",
          url: "https://ci.example.com/run/43",
        },
        {
          name: "Lint",
          workflow: "quality",
          state: "IN_PROGRESS",
          description: "Running",
          url: "https://ci.example.com/run/44",
        },
      ],
      deployments: [
        {
          id: 7,
          environment: "production",
          state: "success",
          description: "Live",
          environmentUrl: "https://prod.example.com",
        },
      ],
    });

    renderView();

    expect(screen.getByText("#42 Add PR tab")).toBeTruthy();
    expect(screen.getByText("workspace.pr.approved")).toBeTruthy();
    expect(screen.getByText("build / CI")).toBeTruthy();
    expect(screen.getByText("test / Unit tests")).toBeTruthy();
    expect(screen.getByText("quality / Lint")).toBeTruthy();
    expect(getCheckStatePresentation("SUCCESS")).toEqual({ icon: "success", color: "success.main" });
    expect(getCheckStatePresentation("FAILURE")).toEqual({ icon: "failure", color: "error.main" });
    expect(screen.getByRole("img", { name: "workspace.pr.checkState.in_progress" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "workspace.pr.checkState.failure" })).toBeTruthy();
    expect(screen.getByText("production")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "workspace.pr.viewDetails" }));
    expect(mocked.openLink).toHaveBeenCalledWith({ url: "https://github.com/acme/repo/pull/42" });

    expect(mocked.refreshWorkspacePullRequest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "workspace.pr.refresh" }));
    await waitFor(() =>
      expect(mocked.refreshWorkspacePullRequest).toHaveBeenCalledWith({ workspaceId: "workspace-1" }),
    );
  });

  it.each([
    ["SKIPPED", { icon: "skipped", color: "text.disabled" }],
    ["NEUTRAL", { icon: "skipped", color: "text.disabled" }],
    ["STALE", { icon: "skipped", color: "text.disabled" }],
    ["IN_PROGRESS", { icon: "running", color: "warning.main" }],
    ["QUEUED", { icon: "waiting", color: "text.secondary" }],
    ["PENDING", { icon: "waiting", color: "text.secondary" }],
    ["WAITING", { icon: "waiting", color: "text.secondary" }],
    ["REQUESTED", { icon: "waiting", color: "text.secondary" }],
    ["EXPECTED", { icon: "waiting", color: "text.secondary" }],
    ["ERROR", { icon: "failure", color: "error.main" }],
  ])("presents a %s check distinctly", (state, presentation) => {
    expect(getCheckStatePresentation(state)).toEqual(presentation);
  });

  it("shows the branch pull request's unresolved review threads and opens its conversation", () => {
    setupSelectedWorkspace();
    setLivePullRequest({
      number: 42,
      title: "Add PR tab",
      status: "review",
      url: "https://github.com/acme/repo/pull/42",
      unresolvedReviewThreads: 3,
      checks: [{ name: "CI", state: "FAILURE" }],
    });

    renderView();

    fireEvent.click(screen.getByText("workspace.pr.attention.unresolved-threads"));
    expect(mocked.openLink).toHaveBeenCalledWith({ url: "https://github.com/acme/repo/pull/42" });
  });

  it("hands the failed checks to the workspace's agent from a failed check", async () => {
    setupSelectedWorkspace();
    setLivePullRequest({
      number: 42,
      title: "Add PR tab",
      status: "review",
      url: "https://github.com/acme/repo/pull/42",
      checks: [
        { name: "CI", state: "SUCCESS" },
        { name: "Unit tests", state: "FAILURE" },
      ],
    });

    renderView();

    const buttons = screen.getAllByRole("button", { name: "workspace.pr.sendToAgent.checks" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0] as HTMLElement);

    await waitFor(() =>
      expect(mocked.handOff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        cwd: "/tmp/workspace-1",
        text: "Failed checks on #42",
        tabId: undefined,
        sessionId: undefined,
      }),
    );
    expect(mocked.feedback).toHaveBeenCalledWith({ workspaceId: "workspace-1", focus: "checks" });
    expect(mocked.openLink).not.toHaveBeenCalled();
  });

  it("shows the send button busy while the feedback is read, and sends it once", async () => {
    setupSelectedWorkspace();
    setLivePullRequest({ number: 42, status: "review", checks: [{ name: "Unit tests", state: "FAILURE" }] });
    let finish = (_value: object) => {};
    mocked.feedback.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    renderView();

    const button = screen.getByRole("button", { name: "workspace.pr.sendToAgent.checks" });
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    fireEvent.click(button);
    expect(mocked.feedback).toHaveBeenCalledTimes(1);

    await act(async () => finish({ prompt: "Failed checks on #42" }));
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("false"));
    expect(mocked.handOff).toHaveBeenCalledTimes(1);
  });

  it("hands the review comments to the agent that opened the pull request", async () => {
    setupSelectedWorkspace();
    setLivePullRequest({
      number: 42,
      title: "Add PR tab",
      status: "review",
      url: "https://github.com/acme/repo/pull/42",
      unresolvedReviewThreads: 1,
      source: "agent",
      originTabId: "tab-1",
      originSessionId: "claude-1",
    });

    renderView();

    fireEvent.click(screen.getByRole("button", { name: "workspace.pr.sendToAgent.reviews" }));

    await waitFor(() =>
      expect(mocked.handOff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        cwd: "/tmp/workspace-1",
        text: "Failed checks on #42",
        tabId: "tab-1",
        sessionId: "claude-1",
      }),
    );
    expect(mocked.feedback).toHaveBeenCalledWith({ workspaceId: "workspace-1", focus: "reviews" });
  });

  it("closes the merge method menu after selecting a method", () => {
    setupSelectedWorkspace();
    setLivePullRequest({
      number: 42,
      title: "Add PR tab",
      status: "open",
      branch: "feature/pr-tab",
      baseBranch: "main",
      url: "https://github.com/acme/repo/pull/42",
      checks: [],
      deployments: [],
    });

    renderView();

    const mergeButton = screen.getByRole("button", { name: "workspace.pr.merge" });
    const mergeMenuButton = mergeButton.parentElement?.querySelectorAll("button")[1];
    expect(mergeMenuButton).toBeTruthy();

    fireEvent.click(mergeMenuButton as HTMLElement);
    expect(screen.getByText("workspace.pr.squashMerge")).toBeTruthy();

    fireEvent.click(screen.getByText("workspace.pr.squashMerge"));

    expect(screen.getByRole("button", { name: "workspace.pr.squash" })).toBeTruthy();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("keeps the remote branch when its option is turned off in the merge menu", async () => {
    setupSelectedWorkspace();
    setLivePullRequest({
      number: 42,
      title: "Add PR tab",
      status: "open",
      branch: "feature/pr-tab",
      baseBranch: "main",
      url: "https://github.com/acme/repo/pull/42",
      checks: [],
      deployments: [],
    });
    mocked.mergePullRequest.mockResolvedValue({});

    renderView();

    fireEvent.click(screen.getByRole("button", { name: "workspace.pr.mergeMethod" }));
    const option = screen.getByRole("menuitemcheckbox", { name: "workspace.pr.deleteBranch" });
    expect(option.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(option);
    // Toggling an option leaves the menu open.
    expect(option.getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "workspace.pr.merge" }));

    await waitFor(() =>
      expect(mocked.mergePullRequest).toHaveBeenCalledWith(expect.objectContaining({ deleteBranch: false })),
    );
  });

  it("applies merge results to the original workspace even if selection changes mid-flight", async () => {
    setupSelectedWorkspace();
    seedWorkspaces([
      { id: "workspace-1", localPath: "/tmp/workspace-1" } as never,
      { id: "workspace-2", localPath: "/tmp/workspace-2" } as never,
    ]);
    setLivePullRequest({
      number: 42,
      title: "Add PR tab",
      status: "open",
      branch: "feature/pr-tab",
      baseBranch: "main",
      url: "https://github.com/acme/repo/pull/42",
      checks: [],
      deployments: [],
    });

    let resolveMerge: (() => void) | undefined;
    mocked.mergePullRequest.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveMerge = resolve;
        }),
    );

    renderView();

    fireEvent.click(screen.getByRole("button", { name: "workspace.pr.merge" }));
    await waitFor(() => expect(resolveMerge).toBeTruthy());

    workspaceStore.setState({
      activeWorkspaceId: "workspace-2",
    });

    await act(async () => {
      resolveMerge?.();
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(rendererQueryClient.getQueryData(liveKey("workspace-1"))).toEqual(
        expect.objectContaining({ number: 42, complete: true, status: "merged" }),
      ),
    );
    expect(rendererQueryClient.getQueryData(liveKey("workspace-2"))).toBeNull();
  });

  it("moves the branch's merged pull request to History", () => {
    setupSelectedWorkspace();
    mocked.listPullRequests.mockReturnValue(new Promise(() => {}));
    setLivePullRequest({ number: 44, nameWithOwner: "acme/repo", title: "Done", status: "merged", complete: true });
    rendererQueryClient.setQueryData(pullRequestQueries.history("workspace-1").queryKey, [
      buildHistoricalPullRequest({ id: "history-done", prId: "44", state: "merged", title: "Done" }),
    ]);

    renderView();

    expect(screen.queryByText("workspace.pr.empty")).toBeNull();
    const history = screen.getByRole("region", { name: "workspace.pr.history" });
    // History starts folded: only its heading shows until it is opened.
    expect(within(history).queryByText("#44 Done")).toBeNull();
    fireEvent.click(within(history).getByRole("button", { name: /workspace\.pr\.history/ }));
    expect(within(history).getByText("#44 Done")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "workspace.pr.merge" })).toBeNull();
  });

  it("shows the workspace's pull request in full and its earlier ones, open ones included, under History", () => {
    setupSelectedWorkspace();
    mocked.listPullRequests.mockReturnValue(new Promise(() => {}));
    setLivePullRequest({ number: 44, nameWithOwner: "acme/repo", title: "Current", status: "open" });
    rendererQueryClient.setQueryData(pullRequestQueries.history("workspace-1").queryKey, [
      buildHistoricalPullRequest({ id: "history-current", prId: "44", state: "open", title: "Current" }),
      buildHistoricalPullRequest({ id: "history-open", prId: "43", state: "open", title: "Old branch PR" }),
      buildHistoricalPullRequest({
        id: "history-merged",
        prId: "41",
        state: "merged",
        title: "Older merged PR",
        resolvedAt: "2024-01-02T00:00:00.000Z",
      }),
    ]);

    renderView();

    expect(screen.getByText("#44 Current")).toBeTruthy();
    const history = screen.getByRole("region", { name: "workspace.pr.history" });
    fireEvent.click(within(history).getByRole("button", { name: /workspace\.pr\.history/ }));
    expect(within(history).getByText("#43 Old branch PR")).toBeTruthy();
    expect(within(history).getByText("#41 Older merged PR")).toBeTruthy();
    expect(within(history).queryByText("#44 Current")).toBeNull();
  });
});

import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
