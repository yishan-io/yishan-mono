// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pullRequestQueries } from "../queries/pullRequestQueries";
import { startPullRequestNotifications } from "./pullRequestNotifications";

const mocks = vi.hoisted(() => ({ showNotification: vi.fn(async (_input: unknown) => undefined) }));
vi.mock("@renderer/domains/notification", () => ({ showNotification: mocks.showNotification }));
vi.mock("@renderer/i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

const WORKTREE = "/tmp/ws-1";
let bus = createDaemonEventTestBus();
let stop = () => {};

const pr = (fields: Partial<WorkspacePullRequest>): WorkspacePullRequest => ({
  number: 7,
  nameWithOwner: "acme/app",
  title: "Fix login",
  status: "open",
  ...fields,
});

function emitUpdated(pullRequest: WorkspacePullRequest) {
  bus.emit("workspace.pullRequest.updated", { workspaceId: "ws-1", workspaceWorktreePath: WORKTREE, pullRequest });
}

beforeEach(() => {
  seedWorkspaces([{ id: "ws-1", name: "login-fix", localPath: WORKTREE }]);
  workspaceStore.setState({ activeWorkspaceId: "ws-other" });
  bus = createDaemonEventTestBus();
  stop = startPullRequestNotifications(bus.subscribe);
});

afterEach(() => {
  stop();
  mocks.showNotification.mockClear();
  rendererQueryClient.clear();
});

describe("startPullRequestNotifications", () => {
  it("notifies when a pull request's checks fail, then when they pass", () => {
    emitUpdated(pr({ checks: [{ name: "test", state: "IN_PROGRESS" }] }));
    expect(mocks.showNotification).not.toHaveBeenCalled();

    emitUpdated(pr({ checks: [{ name: "test", state: "FAILURE" }] }));
    emitUpdated(pr({ checks: [{ name: "test", state: "FAILURE" }] }));
    expect(mocks.showNotification).toHaveBeenCalledTimes(1);
    expect(mocks.showNotification).toHaveBeenCalledWith({
      eventType: "pull-request",
      title: "#7 Fix login",
      body: "workspace.pr.news.checks-failed · login-fix",
    });

    emitUpdated(pr({ checks: [{ name: "test", state: "IN_PROGRESS" }] }));
    emitUpdated(pr({ checks: [{ name: "test", state: "SUCCESS" }] }));
    expect(mocks.showNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: "workspace.pr.news.checks-passed · login-fix" }),
    );
  });

  it("compares the first event with the pull request the navigator last read", () => {
    rendererQueryClient.setQueryData(pullRequestQueries.current("ws-1").queryKey, {
      pullRequest: pr({ reviewDecision: "APPROVED" }),
    });
    bus.emit("workspace.pullRequest.updated", {
      workspaceId: "ws-1",
      workspaceWorktreePath: WORKTREE,
      pullRequest: pr({ status: "merged", complete: true }),
    });

    expect(mocks.showNotification).toHaveBeenCalledWith(
      expect.objectContaining({ body: "workspace.pr.news.merged · login-fix" }),
    );
  });

  it("stays quiet while the user looks at the workspace", () => {
    workspaceStore.setState({ activeWorkspaceId: "ws-1" });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    emitUpdated(pr({ mergeable: "MERGEABLE" }));
    emitUpdated(pr({ mergeable: "CONFLICTING" }));

    expect(mocks.showNotification).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("tells what became of an automatic fix, even in view", () => {
    workspaceStore.setState({ activeWorkspaceId: "ws-1" });
    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    bus.emit("workspace.pullRequest.autoFix", { workspaceId: "ws-1", pullRequest: pr({}), outcome: "gave-up" });

    expect(mocks.showNotification).toHaveBeenCalledWith({
      eventType: "pull-request",
      title: "#7 Fix login",
      body: "workspace.pr.autoFix.gave-up · login-fix",
    });
  });
});
