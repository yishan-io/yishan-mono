import { Avatar, Box, CircularProgress } from "@mui/material";
import { CliSpinner } from "@renderer/ui/common/CliSpinner";
import { SIDEBAR_ICON_SIZE, SIDEBAR_ICON_SLOT, sidebarIconSlotSx } from "@renderer/ui/common/sidebarItem";
import { getNotificationColor } from "@renderer/ui/notification/notificationTone";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import { PrimaryWorkspaceIcon, WorkspaceIcon } from "@renderer/ui/workspace/workspaceIcons";
import type { ReactNode } from "react";
import { LuFolder } from "react-icons/lu";
import type { TreeProject, TreeWorkspace } from "./types";

const STATUS_DOT_SIZE = 6;

/** A project row's icon; the Local Folders group shows a folder on the same tile. */
export function ProjectRowIcon({ project }: { project: TreeProject }) {
  if (!project.isLocalFolderGroup) {
    return <ProjectIcon icon={project.icon} color={project.color} size={SIDEBAR_ICON_SLOT} />;
  }

  return (
    <Avatar
      variant="rounded"
      sx={{
        width: SIDEBAR_ICON_SLOT,
        height: SIDEBAR_ICON_SLOT,
        flexShrink: 0,
        bgcolor: "action.selected",
        color: "text.secondary",
      }}
    >
      <LuFolder size={12} />
    </Avatar>
  );
}

/** A workspace row's icon: a folder for a local folder, a tinted cube for the primary one, an outlined cube otherwise. */
export function WorkspaceRowIcon({ workspace }: { workspace: TreeWorkspace }) {
  return (
    <Box component="span" sx={sidebarIconSlotSx}>
      {workspace.isLocalFolder ? (
        <LuFolder size={SIDEBAR_ICON_SIZE} data-testid={`workspace-folder-icon-${workspace.id}`} />
      ) : workspace.kind === "local" ? (
        <PrimaryWorkspaceIcon size={SIDEBAR_ICON_SIZE} data-testid={`workspace-primary-icon-${workspace.id}`} />
      ) : (
        <WorkspaceIcon size={SIDEBAR_ICON_SIZE} data-testid={`workspace-icon-${workspace.id}`} />
      )}
    </Box>
  );
}

/** A workspace's state at the end of its row: creating, running, or an unread notification. */
export function WorkspaceRowStatus({ workspace }: { workspace: TreeWorkspace }) {
  const id = workspace.id;
  if (workspace.isCreating) {
    return (
      <StatusSlot>
        <CircularProgress size={10} thickness={6} color="inherit" data-testid={`workspace-creating-spinner-${id}`} />
      </StatusSlot>
    );
  }

  if (workspace.runtimeStatus === "running") {
    return (
      <StatusSlot>
        <Box component="span" sx={{ display: "inline-flex" }} data-testid={`workspace-status-running-spinner-${id}`}>
          <CliSpinner fontSize={14} />
        </Box>
      </StatusSlot>
    );
  }

  const tone = workspace.notificationTone ?? "none";
  if (tone === "none") return null;
  const badgeName = tone === "waiting_input" ? "waiting-input" : tone;
  return (
    <StatusSlot>
      <Box
        component="span"
        data-testid={`workspace-status-${badgeName}-badge-${id}`}
        sx={{
          width: STATUS_DOT_SIZE,
          height: STATUS_DOT_SIZE,
          borderRadius: "50%",
          bgcolor: getNotificationColor(tone),
        }}
      />
    </StatusSlot>
  );
}

function StatusSlot({ children }: { children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={{
        width: 12,
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "text.secondary",
      }}
    >
      {children}
    </Box>
  );
}
