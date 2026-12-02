import { Box, Stack, Typography } from "@mui/material";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { LuGitBranch } from "react-icons/lu";
import { inspectGitRepository } from "../../commands/gitCommands";
import { livePrStatus } from "../../pull-request";
import { gitProjectionStore } from "../../state/gitProjectionStore";

type WorkspaceGitInfoProps = {
  workspace: WorkspaceRecord;
  /** The project's primary checkout: its source branch is not shown. */
  isPrimaryWorkspace: boolean;
};

function InfoRow({ children }: { children: ReactNode }) {
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
      {children}
    </Stack>
  );
}

function BranchRow({ label, branch }: { label: string; branch: string }) {
  return (
    <InfoRow>
      <LuGitBranch size={14} />
      <Typography variant="caption" sx={{ color: "text.secondary", lineHeight: 1.2 }}>
        <Box component="span" sx={{ textTransform: "uppercase", letterSpacing: 0.4, color: "info.main" }}>
          {label}:
        </Box>{" "}
        {branch}
      </Typography>
    </InfoRow>
  );
}

/**
 * The git rows of the workspace info popper: current branch, source branch and pull request.
 * Revalidates the current branch when shown, so a branch switched in a terminal is not stale.
 */
export function WorkspaceGitInfo({ workspace, isPrimaryWorkspace }: WorkspaceGitInfoProps) {
  const { t } = useTranslation();
  const isFolder = isFolderWorkspace(workspace);
  const currentBranch = gitProjectionStore((state) => state.currentBranchByWorkspaceId[workspace.id] ?? "");
  const pullRequest = gitProjectionStore((state) => state.pullRequestByWorkspaceId?.[workspace.id]);

  useEffect(() => {
    if (isFolder || !workspace.localPath) {
      return;
    }
    let cancelled = false;
    inspectGitRepository({ workspaceId: workspace.id })
      .then((result) => {
        if (!cancelled) {
          gitProjectionStore.getState().setWorkspaceCurrentBranch(workspace.id, result.currentBranch ?? "");
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isFolder, workspace.id, workspace.localPath]);

  if (isFolder) {
    return null;
  }

  const unavailableLabel = t("workspace.info.unavailable");
  const displayBranch = currentBranch.trim() || workspace.branch?.trim() || unavailableLabel;
  const sourceBranch = workspace.sourceBranch?.trim() || "";
  const showSourceBranch = !isPrimaryWorkspace && Boolean(sourceBranch) && sourceBranch !== displayBranch;

  return (
    <>
      <BranchRow label={t("workspace.info.branch")} branch={displayBranch} />
      {showSourceBranch ? <BranchRow label={t("workspace.info.sourceBranch")} branch={sourceBranch} /> : null}
      {pullRequest ? (
        <Stack spacing={0.25} sx={{ mt: 1 }}>
          <Typography
            variant="caption"
            sx={{ textTransform: "uppercase", letterSpacing: 0.4, color: "text.primary", lineHeight: 1.2 }}
          >
            {t("workspace.pr.tab")}
          </Typography>
          <InfoRow>
            <PullRequestIcon state={livePrStatus(pullRequest)} size={14} />
            <Typography variant="caption" noWrap sx={{ color: "text.secondary", lineHeight: 1.2 }}>
              #{pullRequest.number}
              {pullRequest.title ? ` ${pullRequest.title}` : ""}
            </Typography>
          </InfoRow>
        </Stack>
      ) : null}
    </>
  );
}
