import { Box, Stack, Typography } from "@mui/material";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuGitBranch } from "react-icons/lu";
import { branchQueries } from "../../queries/branchQueries";
import { livePrStatus } from "../../queries/pullRequestQueries";
import { pullRequestQueries } from "../../queries/pullRequestQueries";

type WorkspaceGitInfoProps = {
  workspace: WorkspaceRecord;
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
 * The pull request is the one already known: showing the popper does not look it up.
 */
export function WorkspaceGitInfo({ workspace }: WorkspaceGitInfoProps) {
  const { t } = useTranslation();
  const isFolder = workspace.kind === "folder";
  const hasGit = !isFolder && Boolean(workspace.localPath);
  const { data: currentBranch = "" } = useQuery(branchQueries.current(hasGit ? workspace.id : undefined));
  const { data: pullRequest } = useQuery({ ...pullRequestQueries.live(workspace.id), enabled: false });

  if (isFolder) {
    return null;
  }

  const unavailableLabel = t("workspace.info.unavailable");
  const displayBranch = currentBranch.trim() || workspace.branch?.trim() || unavailableLabel;
  const sourceBranch = workspace.sourceBranch?.trim() || "";
  const showSourceBranch = workspace.kind !== "primary" && Boolean(sourceBranch) && sourceBranch !== displayBranch;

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
