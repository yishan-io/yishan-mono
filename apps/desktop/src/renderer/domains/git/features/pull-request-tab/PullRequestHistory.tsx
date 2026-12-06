import { Box, ButtonBase, Typography } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import { BranchFlow } from "@renderer/ui/git/BranchFlow";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import { useTranslation } from "react-i18next";
import type { PullRequestRecord } from "../../queries/pullRequestQueries";

interface Props {
  pastPullRequests: PullRequestRecord[];
  showTopDivider: boolean;
}

/** The workspace's earlier pull requests, newest first: each row opens its page. */
export default function PullRequestHistory({ pastPullRequests, showTopDivider }: Props) {
  const { t } = useTranslation();

  if (pastPullRequests.length === 0) {
    return null;
  }

  return (
    <Box
      component="section"
      aria-label={t("workspace.pr.history")}
      sx={showTopDivider ? { borderTop: 1, borderColor: "divider", pt: 2 } : undefined}
    >
      <Typography
        variant="caption"
        component="h3"
        sx={{
          m: 0,
          mb: 0.5,
          color: "text.secondary",
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        {t("workspace.pr.history")} · {pastPullRequests.length}
      </Typography>
      <Box sx={{ mx: -1 }}>
        {pastPullRequests.map((pr) => (
          <HistoryRow key={pr.id} pr={pr} />
        ))}
      </Box>
    </Box>
  );
}

function HistoryRow({ pr }: { pr: PullRequestRecord }) {
  const { t } = useTranslation();
  const isDraft = (pr.metadata as Record<string, unknown> | null)?.isDraft as boolean | undefined;
  const url = pr.url;

  return (
    <ButtonBase
      disabled={!url}
      onClick={url ? () => void openLink({ url }) : undefined}
      title={url ?? undefined}
      sx={{
        width: "100%",
        display: "flex",
        alignItems: "flex-start",
        gap: 1,
        px: 1,
        py: 0.75,
        borderRadius: 1,
        textAlign: "left",
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <Box sx={{ display: "inline-flex", pt: 0.25, flexShrink: 0 }}>
        <PullRequestIcon state={pr.state} isDraft={isDraft} size={14} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" noWrap>
          #{pr.prId}
          {pr.title ? ` ${pr.title}` : ""}
        </Typography>
        {pr.branch || pr.baseBranch ? (
          <BranchFlow
            head={pr.branch || t("workspace.info.unavailable")}
            base={pr.baseBranch || t("workspace.info.unavailable")}
          />
        ) : null}
      </Box>
    </ButtonBase>
  );
}
