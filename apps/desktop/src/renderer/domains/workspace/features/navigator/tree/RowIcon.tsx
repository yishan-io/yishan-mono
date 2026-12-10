import { Box, CircularProgress } from "@mui/material";
import { CliSpinner } from "@renderer/ui/common/CliSpinner";
import { SIDEBAR_ICON_SIZE, sidebarIconSlotSx } from "@renderer/ui/common/sidebarItem";
import { getNotificationColor } from "@renderer/ui/notification/notificationTone";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import { PrimaryWorkspaceIcon, WorkspaceIcon } from "@renderer/ui/workspace/workspaceIcons";
import type { ReactNode } from "react";
import type { TreeProject, TreeWorkspace } from "./types";

const BADGE_SIZE = 6;

/** A project row's icon in its color; a folder project's row also shows its workspace's agent state. */
export function ProjectRowIcon({ project }: { project: TreeProject }) {
  const icon = (
    <ProjectIcon
      icon={project.icon}
      color={project.color}
      size={SIDEBAR_ICON_SIZE}
      testId={`project-row-icon-${project.id}`}
    />
  );
  if (project.folderWorkspace)
    return <WorkspaceStateIcon workspace={project.folderWorkspace}>{icon}</WorkspaceStateIcon>;
  return (
    <Box component="span" sx={sidebarIconSlotSx}>
      {icon}
    </Box>
  );
}

/** A workspace row's icon: a tinted cube for the primary workspace; an outlined cube otherwise. */
export function WorkspaceRowIcon({ workspace }: { workspace: TreeWorkspace }) {
  const id = workspace.id;
  return (
    <WorkspaceStateIcon workspace={workspace}>
      {workspace.kind === "local" ? (
        <PrimaryWorkspaceIcon size={SIDEBAR_ICON_SIZE} data-testid={`workspace-primary-icon-${id}`} />
      ) : (
        <WorkspaceIcon size={SIDEBAR_ICON_SIZE} data-testid={`workspace-icon-${id}`} />
      )}
    </WorkspaceStateIcon>
  );
}

/**
 * The icon of a row that stands for a workspace, with its state: while the
 * workspace is being created or its agent runs, a spinner takes the icon's
 * place, where the eye finds it first; an unread notification is a badge.
 */
function WorkspaceStateIcon({ workspace, children }: { workspace: TreeWorkspace; children: ReactNode }) {
  const id = workspace.id;
  if (workspace.isCreating) {
    return (
      <Box component="span" sx={sidebarIconSlotSx}>
        <CircularProgress size={14} thickness={5} color="inherit" data-testid={`workspace-creating-spinner-${id}`} />
      </Box>
    );
  }

  if (workspace.runtimeStatus === "running") {
    return (
      <Box component="span" sx={sidebarIconSlotSx} data-testid={`workspace-status-running-spinner-${id}`}>
        <CliSpinner fontSize={16} />
      </Box>
    );
  }

  return (
    <Box component="span" sx={{ ...sidebarIconSlotSx, position: "relative" }}>
      {children}
      <NotificationBadge workspace={workspace} />
    </Box>
  );
}

/** An unread notification: a dot in its tone's color on the icon's top-right corner; none while the agent runs. */
function NotificationBadge({ workspace }: { workspace: TreeWorkspace }) {
  const tone = workspace.notificationTone ?? "none";
  if (tone === "none" || workspace.runtimeStatus === "running") return null;
  const badgeName = tone === "waiting_input" ? "waiting-input" : tone;
  return (
    <Box
      component="span"
      data-testid={`workspace-status-${badgeName}-badge-${workspace.id}`}
      sx={{
        position: "absolute",
        top: 1,
        right: 1,
        width: BADGE_SIZE,
        height: BADGE_SIZE,
        borderRadius: "50%",
        bgcolor: getNotificationColor(tone),
        // A ring in the sidebar's color keeps the dot apart from the icon's lines.
        boxShadow: (theme) => `0 0 0 1.5px ${theme.palette.background.paper}`,
      }}
    />
  );
}
