import type { RightPanelDefinition } from "@renderer/app/contracts/rightPanels";
import { LuGitBranch, LuGitPullRequest } from "react-icons/lu";
import { ChangesTabView } from "./features/changes-tab/ChangesTabView";
import { PullRequestTabView } from "./features/pull-request-tab/PullRequestTabView";
import { gitProjectionStore } from "./state/gitProjectionStore";

/** The workspace's uncommitted changes; the icon shows how many files changed. */
export const changesRightPanel: RightPanelDefinition = {
  id: "changes",
  labelKey: "files.changes",
  icon: LuGitBranch,
  requiresGit: true,
  shortcutId: "activate-changes-pane",
  useBadgeCount: (workspaceId) => gitProjectionStore((state) => state.gitChangesCountByWorkspaceId[workspaceId] ?? 0),
  render: () => <ChangesTabView />,
};

/** The workspace branch's pull request. */
export const pullRequestRightPanel: RightPanelDefinition = {
  id: "pr",
  labelKey: "workspace.pr.tab",
  icon: LuGitPullRequest,
  requiresGit: true,
  shortcutId: "activate-pr-pane",
  render: ({ active }) => <PullRequestTabView active={active} />,
};
