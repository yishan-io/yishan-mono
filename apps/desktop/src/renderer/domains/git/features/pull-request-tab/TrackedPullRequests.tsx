import { Box, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { TrackedPullRequest, WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuX } from "react-icons/lu";
import { unwatchPullRequest } from "../../mutations/pullRequestMutations";
import { livePrStatus } from "../../queries/pullRequestQueries";
import { needsAction, pullRequestAttention, pullRequestReference } from "../../queries/trackedPullRequests";
import { BranchPullRequest } from "./BranchPullRequest";
import { PullRequestRow, PullRequestSection } from "./PullRequestSection";
import { SendToAgentButton } from "./SendToAgentButton";

type Props = {
  workspaceId: string;
  /** The branch's pull request, shown first and in full. */
  branch: WorkspacePullRequest | undefined;
  /** The other tracked pull requests, one row each. */
  others: TrackedPullRequest[];
};

/** The pull requests the workspace tracks: the branch's in full, then the agents' rows; nothing without one. */
export function TrackedPullRequests({ workspaceId, branch, others }: Props) {
  const { t } = useTranslation();
  const count = others.length + (branch ? 1 : 0);
  if (count === 0) return null;

  return (
    <PullRequestSection title={t("workspace.pr.track.title")} count={count} level="pane" divided={false}>
      {branch ? (
        <Box sx={{ mx: 1, mb: others.length > 0 ? 1.5 : 0 }}>
          <BranchPullRequest workspaceId={workspaceId} pullRequest={branch} />
        </Box>
      ) : null}
      {others.map((entry) => (
        <TrackedRow
          key={pullRequestReference(entry.pullRequest)}
          workspaceId={workspaceId}
          entry={entry}
          repository={branch?.nameWithOwner}
        />
      ))}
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
  const attention = pullRequestAttention(pr);
  const threads = pr.unresolvedReviewThreads ?? 0;
  const parts = [otherRepository, t(`workspace.pr.source.${entry.source}`, { defaultValue: entry.source })];

  return (
    <PullRequestRow
      icon={<PullRequestIcon state={livePrStatus(pr)} isDraft={pr.isDraft} size={14} />}
      title={`#${pr.number}${pr.title ? ` ${pr.title}` : ""}`}
      detail={
        <Stack direction="row" spacing={0.5} sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="textSecondary" noWrap>
            {parts.filter(Boolean).join(" · ")} ·
          </Typography>
          <Typography variant="caption" color={needsAction(pr) ? "error" : "textSecondary"} noWrap>
            {t(`workspace.pr.attention.${attention}`, { count: threads })}
          </Typography>
          {/* Unresolved threads show even when something more urgent is the attention. */}
          {threads > 0 && attention !== "unresolved-threads" ? (
            <Typography variant="caption" color="textSecondary" noWrap>
              · {t("workspace.pr.attention.unresolved-threads", { count: threads })}
            </Typography>
          ) : null}
        </Stack>
      }
      url={pr.url}
      onOpen={(url) => void openLink({ url })}
      action={
        <Stack direction="row" spacing={0.25} sx={{ alignItems: "center" }}>
          {attention === "checks-failed" ? (
            <SendToAgentButton workspaceId={workspaceId} pullRequest={pr} focus="checks" />
          ) : null}
          {threads > 0 ? <SendToAgentButton workspaceId={workspaceId} pullRequest={pr} focus="reviews" /> : null}
          <Tooltip title={remove.error?.message ?? t("workspace.pr.track.remove")}>
            <IconButton
              aria-label={t("workspace.pr.track.remove")}
              disabled={remove.isPending}
              color={remove.error ? "error" : "default"}
              onClick={() => remove.mutate()}
            >
              <LuX size={16} />
            </IconButton>
          </Tooltip>
        </Stack>
      }
    />
  );
}
