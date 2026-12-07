import { Box, CircularProgress } from "@mui/material";
import { CliSpinner } from "@renderer/ui/common/CliSpinner";
import { SIDEBAR_ICON_SIZE, sidebarIconSlotSx } from "@renderer/ui/common/sidebarItem";
import { getNotificationColor } from "@renderer/ui/notification/notificationTone";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import { PrimaryWorkspaceIcon, WorkspaceIcon } from "@renderer/ui/workspace/workspaceIcons";
import { LuFolders } from "react-icons/lu";
import type { TreeProject, TreeWorkspace } from "./types";

const BADGE_SIZE = 6;

/** A project row's icon in its color; the Local Folders group shows gray stacked folders. */
export function ProjectRowIcon({ project }: { project: TreeProject }) {
  return (
    <Box component="span" sx={sidebarIconSlotSx}>
      {project.isLocalFolderGroup ? (
        <ProjectIcon color="text.secondary" testId="local-folders-group-icon">
          <LuFolders size={SIDEBAR_ICON_SIZE} />
        </ProjectIcon>
      ) : (
        <ProjectIcon icon={project.icon} color={project.color} size={SIDEBAR_ICON_SIZE} />
      )}
    </Box>
  );
}

/**
 * A workspace row's icon: a local folder's chosen icon drawn in its color;
 * a tinted cube for the primary workspace; an outlined cube otherwise. While
 * the workspace is being created or its agent runs, a spinner takes the
 * icon's place, where the eye finds it first.
 */
export function WorkspaceRowIcon({ workspace }: { workspace: TreeWorkspace }) {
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
      <Box component="span" sx={{ display: "inline-flex" }}>
        {workspace.isLocalFolder ? (
          <ProjectIcon
            icon={workspace.icon}
            color={workspace.color}
            size={SIDEBAR_ICON_SIZE}
            testId={`workspace-folder-icon-${id}`}
          />
        ) : workspace.kind === "local" ? (
          <PrimaryWorkspaceIcon size={SIDEBAR_ICON_SIZE} data-testid={`workspace-primary-icon-${id}`} />
        ) : (
          <WorkspaceIcon size={SIDEBAR_ICON_SIZE} data-testid={`workspace-icon-${id}`} />
        )}
      </Box>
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
