import { Alert, Button } from "@mui/material";
import { EmptyState } from "@renderer/ui/common/EmptyState";
import { useTranslation } from "react-i18next";
import { LuGitPullRequest } from "react-icons/lu";

interface PullRequestEmptyStateProps {
  actionError: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  worktreePath: string | undefined;
}

/** The pull request tab when the workspace's branch has no pull request: a refresh to look again. */
export default function PullRequestEmptyState({
  actionError,
  isRefreshing,
  onRefresh,
  worktreePath,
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
      {actionError ? <Alert severity="error">{actionError}</Alert> : null}
    </EmptyState>
  );
}
