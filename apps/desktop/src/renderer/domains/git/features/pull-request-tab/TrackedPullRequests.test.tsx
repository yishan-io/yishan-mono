// @vitest-environment jsdom

import { AgentChatComposerContext } from "@renderer/app/contracts/agentChat";
import { workspaceStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { ListTrackedPullRequestsResult } from "@shared/contracts/generated/daemon";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PullRequestTabView } from "./PullRequestTabView";

const mocked = vi.hoisted(() => ({
  tracked: { pullRequests: [] } as ListTrackedPullRequestsResult,
  history: [] as object[],
  unwatch: vi.fn(async (_params: unknown): Promise<object> => ({})),
  feedback: vi.fn(async (_params: unknown): Promise<object> => ({ prompt: "Review feedback on #7" })),
  handOff: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "workspace.refreshPullRequest": async () => ({}),
    "workspace.listPullRequests": async () => ({ pullRequests: mocked.history }),
    "workspace.listTrackedPullRequests": async () => mocked.tracked,
    "workspace.unwatchPullRequest": (params: unknown) => mocked.unwatch(params),
    "workspace.readPullRequestFeedback": (params: unknown) => mocked.feedback(params),
  });
});

function renderView() {
  workspaceStore.setState({ activeWorkspaceId: "workspace-1" });
  seedWorkspaces([{ id: "workspace-1", localPath: "/tmp/workspace-1" } as never]);
  return render(
    <QueryClientProvider client={rendererQueryClient}>
      <AgentChatComposerContext.Provider value={{ attach: () => "", handOff: mocked.handOff }}>
        <PullRequestTabView />
      </AgentChatComposerContext.Provider>
    </QueryClientProvider>,
  );
}

const agentPullRequest = {
  pullRequest: {
    number: 7,
    nameWithOwner: "acme/repo",
    title: "Fix login",
    url: "https://github.com/acme/repo/pull/7",
    githubState: "OPEN",
    checks: [{ name: "test", state: "FAILURE" }],
  },
  source: "agent",
};

afterEach(() => {
  cleanup();
  mocked.tracked = { pullRequests: [] };
  mocked.history = [];
  mocked.unwatch.mockClear();
  mocked.feedback.mockClear();
  mocked.handOff.mockClear();
  rendererQueryClient.clear();
});

describe("tracked pull requests in the PR pane", () => {
  it("lists a pull request an agent opened, not as the branch's, and stops tracking it", async () => {
    mocked.tracked = { pullRequests: [agentPullRequest] };
    // The daemon records registered pull requests too: the row must not become the branch's pull request.
    mocked.history = [
      {
        id: "row-7",
        workspaceId: "workspace-1",
        nameWithOwner: "acme/repo",
        prId: "7",
        state: "open",
        source: "agent",
        detectedAt: "2026-12-07T00:00:00Z",
      },
    ];
    renderView();

    expect(await screen.findByText("#7 Fix login")).toBeTruthy();
    expect(screen.getByText("workspace.pr.attention.checks-failed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "workspace.pr.viewDetails" })).toBeNull();
    expect(screen.queryByText("workspace.pr.history")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "workspace.pr.track.remove" }));
    await waitFor(() =>
      expect(mocked.unwatch).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        reference: "https://github.com/acme/repo/pull/7",
      }),
    );
  });

  it("shows unresolved review threads even when failed checks come first", async () => {
    mocked.tracked = {
      pullRequests: [
        { ...agentPullRequest, pullRequest: { ...agentPullRequest.pullRequest, unresolvedReviewThreads: 2 } },
      ],
    };
    renderView();

    expect(await screen.findByText("workspace.pr.attention.checks-failed")).toBeTruthy();
    expect(screen.getByText("· workspace.pr.attention.unresolved-threads")).toBeTruthy();
  });

  it("hands the review comments to the agent that opened the pull request", async () => {
    mocked.tracked = {
      pullRequests: [
        {
          ...agentPullRequest,
          originTabId: "tab-1",
          originSessionId: "claude-1",
          pullRequest: { ...agentPullRequest.pullRequest, unresolvedReviewThreads: 1 },
        },
      ],
    };
    renderView();

    fireEvent.click(await screen.findByRole("button", { name: "workspace.pr.sendToAgent.reviews" }));

    await waitFor(() =>
      expect(mocked.handOff).toHaveBeenCalledWith({
        workspaceId: "workspace-1",
        cwd: "/tmp/workspace-1",
        text: "Review feedback on #7",
        tabId: "tab-1",
        sessionId: "claude-1",
      }),
    );
    expect(mocked.feedback).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      reference: "https://github.com/acme/repo/pull/7",
      focus: "reviews",
    });
  });

  it("shows no Tracked section without one", async () => {
    renderView();

    expect(await screen.findByText("workspace.pr.empty")).toBeTruthy();
    expect(screen.queryByText(/workspace.pr.track.title/)).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says why pull requests cannot be read", async () => {
    mocked.tracked = { pullRequests: [], githubStatus: { kind: "not-logged-in", message: "gh auth login" } };
    renderView();

    expect(await screen.findByText("workspace.pr.status.notLoggedIn")).toBeTruthy();
  });
});
