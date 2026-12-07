import { Box, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { TrackedPullRequest } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuX } from "react-icons/lu";
import { unwatchPullRequest } from "../../mutations/pullRequestMutations";
import { livePrStatus } from "../../queries/pullRequestQueries";
import { needsAction, pullRequestAttention, pullRequestReference } from "../../queries/trackedPullRequests";
import { AddPullRequest } from "./AddPullRequest";
import { PullRequestRow, PullRequestSection } from "./PullRequestSection";

type Props = {
  workspaceId: string;
  /** The tracked pull requests other than the branch's. */
  tracked: TrackedPullRequest[];
  /** The repository of the workspace's own pull requests; others name theirs. */
  repository: string | undefined;
  showTopDivider: boolean;
};

/** The pull requests agents opened or the user added, with a field to add one. */
export function TrackedPullRequests({ workspaceId, tracked, repository, showTopDivider }: Props) {
  const { t } = useTranslation();

  return (
    <PullRequestSection
      title={t("workspace.pr.track.title")}
      count={tracked.length}
      level="pane"
      divided={showTopDivider}
    >
      {tracked.map((entry) => (
        <TrackedRow
          key={pullRequestReference(entry.pullRequest)}
          workspaceId={workspaceId}
          entry={entry}
          repository={repository}
        />
      ))}
      <Box sx={{ px: 1, pt: 0.5 }}>
        <AddPullRequest workspaceId={workspaceId} />
      </Box>
    </PullRequestSection>
  );
}

function TrackedRow({
  workspaceId,
  entry,
  repository,
}: { workspaceId: string; entry: TrackedPullRequest; repository?: string }) {
  const { t } = useTranslation();
  const pr = entry.pullRequest;
  const reference = pullRequestReference(pr);
  const remove = useMutation({
    networkMode: "always",
    mutationFn: () => unwatchPullRequest({ workspaceId, reference }),
  });
  const otherRepository =
    pr.nameWithOwner && pr.nameWithOwner.toLowerCase() !== repository?.toLowerCase() ? pr.nameWithOwner : null;
  const parts = [otherRepository, t(`workspace.pr.source.${entry.source}`, { defaultValue: entry.source })];

  return (
    <PullRequestRow
      icon={<PullRequestIcon state={livePrStatus(pr)} isDraft={pr.isDraft} size={14} />}
      title={`#${pr.number}${pr.title ? ` ${pr.title}` : ""}`}
      detail={
        <Stack direction="row" spacing={0.5} sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" noWrap>
            {parts.filter(Boolean).join(" · ")} ·
          </Typography>
          <Typography variant="caption" color={needsAction(pr) ? "error.main" : "text.secondary"} noWrap>
            {t(`workspace.pr.attention.${pullRequestAttention(pr)}`, { count: pr.unresolvedReviewThreads ?? 0 })}
          </Typography>
        </Stack>
      }
      url={pr.url}
      onOpen={(url) => void openLink({ url })}
      action={
        <Tooltip title={remove.error?.message ?? t("workspace.pr.track.remove")}>
          <IconButton
            size="xs"
            aria-label={t("workspace.pr.track.remove")}
            disabled={remove.isPending}
            color={remove.error ? "error" : "default"}
            onClick={() => remove.mutate()}
          >
            <LuX size={14} />
          </IconButton>
        </Tooltip>
      }
    />
  );
}
