import { Alert, Button, Stack } from "@mui/material";
import { EmptyState } from "@renderer/ui/common/EmptyState";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuGitPullRequest } from "react-icons/lu";

interface PullRequestEmptyStateProps {
  actionError: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  worktreePath: string | undefined;
  /** Why GitHub cannot be read, shown above the rest. */
  status?: ReactNode;
  /** A field to track another pull request. */
  addPullRequest?: ReactNode;
}

/**
 * The pull request tab when the workspace tracks no pull request: why GitHub cannot be read, if so, a refresh to
 * look for the branch's again, and a field to track another.
 */
export default function PullRequestEmptyState({
  actionError,
  isRefreshing,
  onRefresh,
  worktreePath,
  status,
  addPullRequest,
}: PullRequestEmptyStateProps) {
  const { t } = useTranslation();

  return (
    <EmptyState
      icon={<LuGitPullRequest size={24} />}
      title={t("workspace.pr.empty")}
      action={
        <Button variant="outlined" size="small" onClick={onRefresh} disabled={isRefreshing || !worktreePath}>
          {isRefreshing ? t("workspace.pr.refreshing") : t("workspace.pr.refresh")}
        </Button>
      }
    >
      <Stack spacing={1.5} sx={{ width: "100%", maxWidth: 360 }}>
        {status}
        {actionError ? <Alert severity="error">{actionError}</Alert> : null}
        {addPullRequest}
      </Stack>
    </EmptyState>
  );
}
