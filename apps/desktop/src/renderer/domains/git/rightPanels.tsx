import type { RightPanel } from "@renderer/app/contracts/rightPanels";
import { LuGitBranch, LuGitPullRequest } from "react-icons/lu";
import { ChangesTabView } from "./features/changes-tab/ChangesTabView";
import { PullRequestTabView } from "./features/pull-request-tab/PullRequestTabView";
import { useChangeTotals } from "./features/workspace-change-totals/WorkspaceChangeTotals";
import { useOpenPullRequests } from "./features/workspace-pull-request-mark/WorkspacePullRequestMark";

/** The workspace's uncommitted changes; the icon shows how many files changed. */
export const changesRightPanel: RightPanel = {
  id: "changes",
  labelKey: "files.changes",
  icon: LuGitBranch,
  requiresGit: true,
  shortcutId: "activate-changes-pane",
  useBadgeCount: (workspaceId) => useChangeTotals(workspaceId).files,
  render: () => <ChangesTabView />,
};

/** The workspace's pull requests; the icon counts those that wait for their author. */
export const pullRequestRightPanel: RightPanel = {
  id: "pr",
  labelKey: "workspace.pr.tab",
  icon: LuGitPullRequest,
  requiresGit: true,
  shortcutId: "activate-pr-pane",
  useBadgeCount: (workspaceId) => useOpenPullRequests(workspaceId).needingAction.length,
  render: ({ active }) => <PullRequestTabView active={active} />,
};
