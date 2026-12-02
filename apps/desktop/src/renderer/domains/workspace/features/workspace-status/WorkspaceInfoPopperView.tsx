import { Box, Paper, Popper, Stack, Typography } from "@mui/material";
import { PullRequestIcon } from "@renderer/domains/git";
import { livePrStatus } from "@renderer/domains/git";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { LuGitBranch } from "react-icons/lu";
import { isFolderWorkspace } from "../../local-folder/localFolder";
import { workspaceName } from "../../naming";

type WorkspaceInfoPopperViewProps = {
  open: boolean;
  anchorEl: HTMLElement | null;
  workspace: WorkspaceRecord | undefined;
  isPrimaryWorkspace: boolean;
  /** Live current branch read from the workspace path via the daemon. */
  currentBranch?: string;
  pullRequest?: WorkspacePullRequest;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
};

/** Renders hover popper with workspace name and branch metadata. */
export function WorkspaceInfoPopperView({
  open,
  anchorEl,
  workspace,
  isPrimaryWorkspace,
  currentBranch,
  pullRequest,
  onMouseEnter,
  onMouseLeave,
}: WorkspaceInfoPopperViewProps) {
  const { t } = useTranslation();
  const unavailableLabel = t("workspace.info.unavailable");
  const displayBranch = currentBranch?.trim() || workspace?.branch?.trim() || unavailableLabel;
  const sourceBranch = workspace?.sourceBranch?.trim() || "";
  const shouldShowSourceBranch = !isPrimaryWorkspace && Boolean(sourceBranch);
  const sourceBranchValue = sourceBranch || unavailableLabel;
  const showSourceBranch = shouldShowSourceBranch && sourceBranchValue !== displayBranch;
  // Folder workspaces have no git branch/source metadata: suppress the branch rows.
  const isFolder = isFolderWorkspace(workspace);

  const prSection = pullRequest ? (
    <Stack
      direction="row"
      spacing={0.5}
      sx={{
        alignItems: "center",
      }}
    >
      <PullRequestIcon state={livePrStatus(pullRequest)} size={14} />
      <Typography
        variant="caption"
        noWrap
        sx={{
          color: "text.secondary",
          lineHeight: 1.2,
        }}
      >
        #{pullRequest.number}
        {pullRequest.title ? ` ${pullRequest.title}` : ""}
      </Typography>
    </Stack>
  ) : null;

  return (
    <Popper
      open={open}
      anchorEl={anchorEl}
      placement="right-start"
      modifiers={[
        {
          name: "offset",
          options: {
            offset: [8, 0],
          },
        },
      ]}
      sx={{ zIndex: (theme) => theme.zIndex.tooltip }}
    >
      <Paper
        data-testid="workspace-info-popper"
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        elevation={4}
        sx={{
          px: 1.25,
          py: 1,
          borderRadius: 1,
          minWidth: 220,
          maxWidth: 320,
        }}
      >
        <Stack spacing={0.75}>
          <Typography
            variant="subtitle2"
            sx={{
              lineHeight: 1.2,
              color: "text.primary",
            }}
            noWrap
          >
            {workspace ? workspaceName(workspace) : ""}
          </Typography>
          {isFolder ? null : (
            <Stack
              direction="row"
              spacing={0.5}
              sx={{
                alignItems: "center",
              }}
            >
              <LuGitBranch size={14} />
              <Typography
                variant="caption"
                sx={{
                  color: "text.secondary",
                  lineHeight: 1.2,
                }}
              >
                <Box component="span" sx={{ textTransform: "uppercase", letterSpacing: 0.4, color: "info.main" }}>
                  {t("workspace.info.branch")}:
                </Box>{" "}
                {displayBranch}
              </Typography>
            </Stack>
          )}
          {showSourceBranch && !isFolder ? (
            <Stack
              direction="row"
              spacing={0.5}
              sx={{
                alignItems: "center",
              }}
            >
              <LuGitBranch size={14} />
              <Typography
                variant="caption"
                sx={{
                  color: "text.secondary",
                  lineHeight: 1.2,
                }}
              >
                <Box component="span" sx={{ textTransform: "uppercase", letterSpacing: 0.4, color: "info.main" }}>
                  {t("workspace.info.sourceBranch")}:
                </Box>{" "}
                {sourceBranchValue}
              </Typography>
            </Stack>
          ) : null}
          {pullRequest ? (
            <Stack spacing={0.25} sx={{ mt: 1 }}>
              <Typography
                variant="caption"
                sx={{ textTransform: "uppercase", letterSpacing: 0.4, color: "text.primary", lineHeight: 1.2 }}
              >
                {t("workspace.pr.tab")}
              </Typography>
              {prSection}
            </Stack>
          ) : null}
        </Stack>
      </Paper>
    </Popper>
  );
}
