import { Box } from "@mui/material";
import { CliSpinner } from "@renderer/ui/common/CliSpinner";
import { getNotificationColor } from "@renderer/ui/notification/notificationTone";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import { CgSpinner } from "react-icons/cg";
import { HiCubeTransparent, HiOutlineCube } from "react-icons/hi2";
import { LuFolder, LuFolderOpen } from "react-icons/lu";
import type { TreeProject, TreeWorkspace } from "./types";

/** A project row's icon; the Local Folders group shows a folder. */
export function ProjectRowIcon({ project, isExpanded }: { project: TreeProject; isExpanded: boolean }) {
  if (!project.isLocalFolderGroup) return <ProjectIcon icon={project.icon} color={project.color} size={20} />;

  return (
    <Box
      component="span"
      sx={{
        width: 20,
        height: 20,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "text.secondary",
      }}
    >
      {isExpanded ? <LuFolderOpen size={16} /> : <LuFolder size={16} />}
    </Box>
  );
}

/** A workspace row's icon with its running, unread or creating state. */
export function WorkspaceRowIcon({ workspace }: { workspace: TreeWorkspace }) {
  const workspaceIconColor = getNotificationColor(workspace.notificationTone ?? "none");

  return (
    <Box component="span" sx={{ width: 16, height: 16, display: "inline-flex", color: workspaceIconColor }}>
      {workspace.isCreating ? (
        <Box
          component="span"
          data-testid={`workspace-creating-spinner-${workspace.id}`}
          sx={{
            display: "inline-flex",
            "@keyframes workspace-creating-spin": {
              from: { transform: "rotate(0deg)" },
              to: { transform: "rotate(360deg)" },
            },
            animation: "workspace-creating-spin 1s linear infinite",
          }}
        >
          <CgSpinner size={16} />
        </Box>
      ) : workspace.isLocalFolder ? (
        <LuFolder size={16} data-testid={`workspace-folder-icon-${workspace.id}`} />
      ) : workspace.runtimeStatus === "running" ? (
        <Box component="span" data-testid={`workspace-status-running-spinner-${workspace.id}`}>
          <CliSpinner fontSize={20} />
        </Box>
      ) : workspace.kind === "local" ? (
        <HiOutlineCube
          size={16}
          data-testid={
            workspace.notificationTone === "waiting_input"
              ? `workspace-status-waiting-input-badge-${workspace.id}`
              : workspace.notificationTone === "done"
                ? `workspace-status-done-badge-${workspace.id}`
                : workspace.notificationTone === "failed"
                  ? `workspace-status-failed-badge-${workspace.id}`
                  : `workspace-kind-local-${workspace.id}`
          }
        />
      ) : (
        <HiCubeTransparent
          size={16}
          data-testid={
            workspace.notificationTone === "waiting_input"
              ? `workspace-status-waiting-input-badge-${workspace.id}`
              : workspace.notificationTone === "done"
                ? `workspace-status-done-badge-${workspace.id}`
                : workspace.notificationTone === "failed"
                  ? `workspace-status-failed-badge-${workspace.id}`
                  : `workspace-icon-${workspace.id}`
          }
        />
      )}
    </Box>
  );
}
