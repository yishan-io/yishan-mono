import { showNotification } from "@renderer/domains/notification";
import { getProjectOfWorkspace, getWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { pullRequestQueries } from "../queries/pullRequestQueries";
import {
  type PullRequestAttention,
  type PullRequestNews,
  isSamePullRequest,
  pullRequestAttention,
  pullRequestNews,
} from "../queries/trackedPullRequests";

const keyOf = (workspaceId: string, pr: WorkspacePullRequest) =>
  `${workspaceId} ${(pr.nameWithOwner ?? "").toLowerCase()}#${pr.number}`;

/**
 * Notifies when a tracked pull request starts waiting for its author, passes its checks, is approved or ends,
 * unless the user is looking at its workspace; returns the teardown. `subscribe` is faked in tests.
 */
export function startPullRequestNotifications(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const lastAttention = new Map<string, PullRequestAttention>();

  const observe = (workspaceId: string, pr: WorkspacePullRequest) => {
    const key = keyOf(workspaceId, pr);
    const before = lastAttention.get(key) ?? listedAttention(workspaceId, pr);
    const after = pullRequestAttention(pr);
    lastAttention.set(key, after);
    const news = pullRequestNews(before, after);
    if (!news || isWorkspaceInView(workspaceId)) return;
    void notify(workspaceId, pr, news).catch((error: unknown) =>
      console.error("Failed to show pull request notification", error),
    );
  };

  const stopBranch = subscribe("workspace.pullRequest.updated", ({ workspaceId, pullRequest }) => {
    if (pullRequest) observe(workspaceId, pullRequest);
  });
  const stopTracked = subscribe(
    "workspace.trackedPullRequest.updated",
    ({ workspaceId, trackedPullRequest, isUntracked }) => {
      if (isUntracked) lastAttention.delete(keyOf(workspaceId, trackedPullRequest.pullRequest));
      else observe(workspaceId, trackedPullRequest.pullRequest);
    },
  );

  return () => {
    stopBranch();
    stopTracked();
  };
}

/** What the pull request waited for in the tracked list the pane last read, before this event marked it stale. */
function listedAttention(workspaceId: string, pr: WorkspacePullRequest): PullRequestAttention | undefined {
  const listed = rendererQueryClient
    .getQueryData(pullRequestQueries.tracked(workspaceId).queryKey)
    ?.pullRequests.find((entry) => isSamePullRequest(entry.pullRequest, pr));
  return listed ? pullRequestAttention(listed.pullRequest) : undefined;
}

function isWorkspaceInView(workspaceId: string): boolean {
  return document.hasFocus() && workspaceStore.getState().activeWorkspaceId === workspaceId;
}

async function notify(workspaceId: string, pr: WorkspacePullRequest, news: PullRequestNews): Promise<void> {
  const workspace = getWorkspace(workspaceId);
  const project = workspace ? getProjectOfWorkspace(workspace)?.name?.trim() : undefined;
  const place = [project, workspace?.name.trim()].filter(Boolean).join(" / ");
  await showNotification({
    eventType: "pull-request",
    title: `#${pr.number}${pr.title ? ` ${pr.title}` : ""}`,
    body: [i18n.t(`workspace.pr.news.${news}`), place].filter(Boolean).join(" · "),
  });
}
