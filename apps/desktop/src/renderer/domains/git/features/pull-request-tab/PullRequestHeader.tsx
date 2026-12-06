import { Alert, Box, Chip, IconButton, Link, Stack, Tooltip, Typography } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import { useWorkspace } from "@renderer/domains/workspace";
import { fetchLatestQuery } from "@renderer/query/queryClient";
import { BranchBadge } from "@renderer/ui/git/BranchBadge";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuArrowRight, LuRefreshCw } from "react-icons/lu";
import { pullRequestQueries } from "../../queries/pullRequestQueries";
import { MergeControls } from "./MergeControls";
import type { PullRequestTabDerivedState } from "./pullRequestTabState";

/** Looks the workspace's pull request up again. */
export function useRefreshPullRequest(workspaceId: string) {
  const { mutate, isPending, error, reset } = useMutation({
    networkMode: "always",
    mutationFn: () => fetchLatestQuery(pullRequestQueries.live(workspaceId)),
  });
  return { isRefreshing: isPending, error: error?.message ?? null, refresh: () => mutate(), clearError: reset };
}

const refreshIconSx = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  transformOrigin: "center",
  animation: "pr-refresh-spin 0.9s linear infinite",
  "@keyframes pr-refresh-spin": {
    from: { transform: "rotate(0deg)" },
    to: { transform: "rotate(360deg)" },
  },
};

type Props = {
  workspaceId: string;
  /** The live pull request; undefined when only its recorded history is known. */
  pullRequest: WorkspacePullRequest | undefined;
  state: PullRequestTabDerivedState;
};

/** Renders the current pull request header and action controls. */
export function PullRequestHeader({ workspaceId, pullRequest, state }: Props) {
  const { t } = useTranslation();
  const hasWorktree = Boolean(useWorkspace(workspaceId)?.localPath);
  const { isRefreshing, error, refresh, clearError } = useRefreshPullRequest(workspaceId);
  const { hasLivePr, liveStatus, prNumber, prTitle, prUrl, prBranch, prBaseBranch } = state;

  return (
    <>
      <Stack spacing={0.75}>
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
          }}
        >
          <PullRequestIcon state={hasLivePr ? (liveStatus ?? "open") : "open"} size={18} />
          <Typography variant="subtitle1" noWrap sx={{ flex: 1, minWidth: 0 }}>
            #{prNumber}
            {prTitle ? ` ${prTitle}` : ""}
          </Typography>
          {liveStatus === "approved" ? (
            <Chip size="small" color="success" variant="outlined" label={t("workspace.pr.approved")} />
          ) : null}
          <Tooltip title={isRefreshing ? t("workspace.pr.refreshing") : t("workspace.pr.refresh")}>
            <span>
              <IconButton
                aria-label={t("workspace.pr.refresh")}
                onClick={() => void refresh()}
                disabled={isRefreshing || !hasWorktree}
              >
                <Box component="span" sx={isRefreshing ? refreshIconSx : undefined}>
                  <LuRefreshCw size={16} />
                </Box>
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0, overflow: "hidden", mt: 0.25 }}>
          <BranchBadge name={prBranch || t("workspace.info.unavailable")} />
          <Box sx={{ flexShrink: 0, display: "inline-flex", alignItems: "center" }}>
            <LuArrowRight size={14} color="currentColor" />
          </Box>
          <BranchBadge name={prBaseBranch || t("workspace.info.unavailable")} />
        </Box>
        {prUrl ? (
          <Link
            component="button"
            type="button"
            underline="hover"
            variant="body2"
            onClick={() => void openLink({ url: prUrl ?? "" })}
            sx={{ alignSelf: "flex-start" }}
          >
            {t("workspace.pr.viewDetails")}
          </Link>
        ) : null}
      </Stack>
      {state.prOpen && hasWorktree ? (
        <MergeControls workspaceId={workspaceId} pullRequest={pullRequest} state={state} />
      ) : null}
      {error ? (
        <Alert severity="error" variant="outlined" onClose={clearError} sx={{ fontSize: 12 }}>
          {error}
        </Alert>
      ) : null}
    </>
  );
}
