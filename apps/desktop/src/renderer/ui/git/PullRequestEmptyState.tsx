import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuGitPullRequest } from "react-icons/lu";

interface PullRequestEmptyStateProps {
  actionError: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  worktreePath: string | undefined;
  /** Why GitHub cannot be read, shown under the line. */
  status?: ReactNode;
}

/**
 * One line when the workspace tracks no pull request, with a refresh to look for the branch's again; why GitHub
 * cannot be read, if so, under it.
 */
export default function PullRequestEmptyState({
  actionError,
  isRefreshing,
  onRefresh,
  worktreePath,
  status,
}: PullRequestEmptyStateProps) {
  const { t } = useTranslation();

  return (
    <Stack spacing={1} sx={{ px: 1.75, py: 0.75 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.secondary", minHeight: 28 }}>
        <LuGitPullRequest size={14} />
        <Typography sx={{ flex: 1, minWidth: 0, fontSize: 12 }}>{t("workspace.pr.empty")}</Typography>
        <Button
          size="small"
          color="inherit"
          onClick={onRefresh}
          disabled={isRefreshing || !worktreePath}
          sx={{ fontSize: 12, minWidth: 0, flexShrink: 0 }}
        >
          {isRefreshing ? t("workspace.pr.refreshing") : t("workspace.pr.refresh")}
        </Button>
      </Box>
      {status}
      {actionError ? <Alert severity="error">{actionError}</Alert> : null}
    </Stack>
  );
}
