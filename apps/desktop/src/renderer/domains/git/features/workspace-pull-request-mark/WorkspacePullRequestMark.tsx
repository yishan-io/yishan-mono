import { Box, Tooltip } from "@mui/material";
import { useWorkspace } from "@renderer/domains/workspace";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuGitPullRequest } from "react-icons/lu";
import { hasGit } from "../../queries/changeQueries";
import { isOpen, needsAction, pullRequestAttention } from "../../queries/pullRequestAttention";
import { livePrStatus, pullRequestQueries } from "../../queries/pullRequestQueries";

/** The workspace's pull request while it is open, and whether it waits for its author. */
export function useOpenPullRequest(workspaceId: string): {
  pullRequest: WorkspacePullRequest | undefined;
  needsAction: boolean;
} {
  const workspace = useWorkspace(workspaceId);
  const { data } = useQuery({ ...pullRequestQueries.current(workspaceId), enabled: hasGit(workspace) });
  const pullRequest = data?.pullRequest && isOpen(data.pullRequest) ? data.pullRequest : undefined;
  return { pullRequest, needsAction: Boolean(pullRequest && needsAction(pullRequest)) };
}

/** The navigator row's pull request mark: red when it waits for its author, else its state; nothing without one. */
export function WorkspacePullRequestMark({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation();
  const { pullRequest, needsAction } = useOpenPullRequest(workspaceId);
  if (!pullRequest) return null;

  const label = `#${pullRequest.number} ${t(`workspace.pr.attention.${pullRequestAttention(pullRequest)}`, {
    count: pullRequest.unresolvedReviewThreads ?? 0,
  })}`;

  return (
    <Tooltip title={label}>
      <Box
        component="span"
        data-testid={`workspace-pull-request-mark-${workspaceId}`}
        aria-label={label}
        sx={{ display: "inline-flex", alignItems: "center", color: "error.main" }}
      >
        {needsAction ? (
          <LuGitPullRequest size={12} />
        ) : (
          <PullRequestIcon state={livePrStatus(pullRequest)} isDraft={pullRequest.isDraft} size={12} />
        )}
      </Box>
    </Tooltip>
  );
}
