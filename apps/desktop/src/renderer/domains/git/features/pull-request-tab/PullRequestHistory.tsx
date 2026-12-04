import { Box, Chip, Divider, Link, Stack, Typography } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import { BranchBadge } from "@renderer/ui/git/BranchBadge";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import { useTranslation } from "react-i18next";
import { LuArrowRight } from "react-icons/lu";
import type { PullRequestRecord } from "../../queries/pullRequestQueries";

interface Props {
  pastPullRequests: PullRequestRecord[];
  showTopDivider: boolean;
}

/** Renders historical pull request entries. */
export default function PullRequestHistory({ pastPullRequests, showTopDivider }: Props) {
  const { t } = useTranslation();

  if (pastPullRequests.length === 0) {
    return null;
  }

  return (
    <>
      {showTopDivider ? <Divider /> : null}
      <Stack spacing={0.5}>
        <Typography variant="subtitle2" color="textSecondary">
          {t("workspace.pr.history")}
        </Typography>
      </Stack>
      <Stack spacing={1.5} divider={<Divider />}>
        {pastPullRequests.map((pr) => (
          <HistoryRow key={pr.id} pr={pr} />
        ))}
      </Stack>
    </>
  );
}

function HistoryRow({ pr }: { pr: PullRequestRecord }) {
  const { t } = useTranslation();
  const isDraft = (pr.metadata as Record<string, unknown> | null)?.isDraft as boolean | undefined;

  return (
    <Stack spacing={0.5}>
      <Stack
        direction="row"
        spacing={1}
        sx={{
          alignItems: "center",
        }}
      >
        <PullRequestIcon state={pr.state} isDraft={isDraft} size={15} />
        <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
          #{pr.prId}
          {pr.title ? ` ${pr.title}` : ""}
        </Typography>
        <Chip size="small" label={pr.state} variant="outlined" sx={{ flexShrink: 0, fontSize: 11, height: 20 }} />
      </Stack>
      {pr.branch || pr.baseBranch ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0, overflow: "hidden" }}>
          <BranchBadge name={pr.branch || t("workspace.info.unavailable")} />
          <Box sx={{ flexShrink: 0, display: "inline-flex", alignItems: "center" }}>
            <LuArrowRight size={13} color="currentColor" />
          </Box>
          <BranchBadge name={pr.baseBranch || t("workspace.info.unavailable")} />
        </Box>
      ) : null}
      {pr.url ? (
        <Link
          component="button"
          type="button"
          underline="hover"
          variant="caption"
          onClick={() => void openLink({ url: pr.url ?? "" })}
          sx={{ alignSelf: "flex-start" }}
        >
          {t("workspace.pr.viewDetails")}
        </Link>
      ) : null}
    </Stack>
  );
}
