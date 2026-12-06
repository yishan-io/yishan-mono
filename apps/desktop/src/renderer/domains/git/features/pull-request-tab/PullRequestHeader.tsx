import { Alert, Box, Chip, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import { useWorkspace } from "@renderer/domains/workspace";
import { fetchLatestQuery } from "@renderer/query/queryClient";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import { BranchFlow } from "@renderer/ui/git/BranchFlow";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuExternalLink, LuRefreshCw } from "react-icons/lu";
import { pullRequestQueries } from "../../queries/pullRequestQueries";
import { MergeControls } from "./MergeControls";
import { PULL_REQUEST_INSET } from "./PullRequestSection";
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
      <Stack spacing={0.5}>
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
          <Box sx={{ display: "inline-flex", pt: 0.25, flexShrink: 0 }}>
            <PullRequestIcon state={hasLivePr ? (liveStatus ?? "open") : "open"} size={16} />
          </Box>
          <Typography
            variant="body2"
            sx={{
              flex: 1,
              minWidth: 0,
              fontWeight: 600,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            #{prNumber}
            {prTitle ? ` ${prTitle}` : ""}
          </Typography>
          {liveStatus === "approved" ? (
            <Chip size="small" color="success" variant="outlined" label={t("workspace.pr.approved")} />
          ) : null}
          <Box sx={{ display: "flex", gap: ICON_BUTTON_GAP, flexShrink: 0, mt: -0.25 }}>
            {prUrl ? (
              <Tooltip title={t("workspace.pr.viewDetails")}>
                <IconButton
                  size="xs"
                  aria-label={t("workspace.pr.viewDetails")}
                  onClick={() => void openLink({ url: prUrl })}
                >
                  <LuExternalLink size={14} />
                </IconButton>
              </Tooltip>
            ) : null}
            <Tooltip title={isRefreshing ? t("workspace.pr.refreshing") : t("workspace.pr.refresh")}>
              <span>
                <IconButton
                  size="xs"
                  aria-label={t("workspace.pr.refresh")}
                  onClick={() => void refresh()}
                  disabled={isRefreshing || !hasWorktree}
                >
                  <Box component="span" sx={isRefreshing ? refreshIconSx : undefined}>
                    <LuRefreshCw size={14} />
                  </Box>
                </IconButton>
              </span>
            </Tooltip>
          </Box>
        </Box>
        <Box sx={{ pl: PULL_REQUEST_INSET }}>
          <BranchFlow
            head={prBranch || t("workspace.info.unavailable")}
            base={prBaseBranch || t("workspace.info.unavailable")}
          />
        </Box>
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
