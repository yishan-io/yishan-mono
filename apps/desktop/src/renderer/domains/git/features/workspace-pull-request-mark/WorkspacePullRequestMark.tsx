import { Box, Tooltip } from "@mui/material";
import { useWorkspace } from "@renderer/domains/workspace";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuGitPullRequest } from "react-icons/lu";
import { hasGit } from "../../queries/changeQueries";
import { livePrStatus, pullRequestQueries } from "../../queries/pullRequestQueries";
import { needsAction, pullRequestAttention } from "../../queries/trackedPullRequests";

/** A workspace's open tracked pull requests, the branch's first, and those that wait for their author. */
export function useOpenPullRequests(workspaceId: string): {
  open: WorkspacePullRequest[];
  needingAction: WorkspacePullRequest[];
} {
  const workspace = useWorkspace(workspaceId);
  const { data } = useQuery({ ...pullRequestQueries.tracked(workspaceId), enabled: hasGit(workspace) });
  const open = (data?.pullRequests ?? [])
    .map((entry) => entry.pullRequest)
    .filter((pr) => !["merged", "closed"].includes(livePrStatus(pr)));
  return { open, needingAction: open.filter(needsAction) };
}

/**
 * The navigator row's pull request mark: red when one waits for its author, else the state of the branch's (or
 * the first) open pull request; nothing without one.
 */
export function WorkspacePullRequestMark({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation();
  const { open, needingAction } = useOpenPullRequests(workspaceId);
  const lead = needingAction[0] ?? open[0];
  if (!lead) return null;

  const label = [lead, ...open.filter((pr) => pr !== lead)]
    .map(
      (pr) =>
        `#${pr.number} ${t(`workspace.pr.attention.${pullRequestAttention(pr)}`, {
          count: pr.unresolvedReviewThreads ?? 0,
        })}`,
    )
    .join("\n");

  return (
    <Tooltip title={<Box sx={{ whiteSpace: "pre-line" }}>{label}</Box>}>
      <Box
        component="span"
        data-testid={`workspace-pull-request-mark-${workspaceId}`}
        aria-label={label}
        sx={{ display: "inline-flex", alignItems: "center", color: "error.main" }}
      >
        {needingAction.length > 0 ? (
          <LuGitPullRequest size={12} />
        ) : (
          <PullRequestIcon state={livePrStatus(lead)} isDraft={lead.isDraft} size={12} />
        )}
      </Box>
    </Tooltip>
  );
}
