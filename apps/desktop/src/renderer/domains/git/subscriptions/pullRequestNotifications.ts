import { showNotification } from "@renderer/domains/notification";
import { getProjectOfWorkspace, getWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import type { WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import { type PullRequestAttention, pullRequestAttention } from "@yishan-io/core/git";
import { isSamePullRequest, pullRequestNews } from "../queries/pullRequestAttention";
import { pullRequestQueries } from "../queries/pullRequestQueries";

const keyOf = (workspaceId: string, pr: WorkspacePullRequest) =>
  `${workspaceId} ${(pr.nameWithOwner ?? "").toLowerCase()}#${pr.number}`;

/**
 * Notifies when a workspace's pull request starts waiting for its author, passes its checks, is approved or ends,
 * unless the user is looking at its workspace, and what became of each automatic fix; returns the teardown. `subscribe` is faked in tests.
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
    void notify(workspaceId, pr, i18n.t(`workspace.pr.news.${news}`)).catch((error: unknown) =>
      console.error("Failed to show pull request notification", error),
    );
  };

  const stopBranch = subscribe("workspace.pullRequest.updated", ({ workspaceId, pullRequest }) => {
    if (pullRequest) observe(workspaceId, pullRequest);
  });

  // Automatic fixes are announced even in view: the agent may be in a tab that is not shown.
  const stopAutoFix = subscribe("workspace.pullRequest.autoFix", ({ workspaceId, pullRequest, outcome }) => {
    void notify(workspaceId, pullRequest, i18n.t(`workspace.pr.autoFix.${outcome}`)).catch((error: unknown) =>
      console.error("Failed to show pull request notification", error),
    );
  });

  return () => {
    stopBranch();
    stopAutoFix();
  };
}

/** What the pull request waited for when the navigator last read it, before this event marked it stale. */
function listedAttention(workspaceId: string, pr: WorkspacePullRequest): PullRequestAttention | undefined {
  const listed = rendererQueryClient.getQueryData(pullRequestQueries.current(workspaceId).queryKey)?.pullRequest;
  return listed && isSamePullRequest(listed, pr) ? pullRequestAttention(listed) : undefined;
}

function isWorkspaceInView(workspaceId: string): boolean {
  return document.hasFocus() && workspaceStore.getState().activeWorkspaceId === workspaceId;
}

async function notify(workspaceId: string, pr: WorkspacePullRequest, message: string): Promise<void> {
  const workspace = getWorkspace(workspaceId);
  const project = workspace ? getProjectOfWorkspace(workspace)?.name?.trim() : undefined;
  const place = [project, workspace?.name.trim()].filter(Boolean).join(" / ");
  await showNotification({
    eventType: "pull-request",
    title: `#${pr.number}${pr.title ? ` ${pr.title}` : ""}`,
    body: [message, place].filter(Boolean).join(" · "),
  });
}
