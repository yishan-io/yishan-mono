import { Box, ButtonBase, Stack, Typography } from "@mui/material";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import { WorkspaceTaskMetadataField } from "@renderer/ui/task/WorkspaceTaskMetadataField";
import type { Details, Task } from "@shared/contracts/generated/daemon";
import { HiCubeTransparent, HiOutlineCube } from "react-icons/hi2";
import { LuFolder } from "react-icons/lu";

type WorkspaceTaskLocationMetadataProps = {
  task: Task;
  details?: Details;
  onProjectNavigate?: (projectId: string) => void;
  onWorkspaceNavigate?: (workspaceId: string, projectId: string) => void;
  t: (key: string) => string;
};

const NAVIGATION_ITEM_SX = {
  display: "inline-flex",
  alignItems: "center",
  gap: 0.75,
  px: 0.5,
  py: 0.25,
  borderRadius: 0.5,
  textAlign: "left",
  "&:hover": { bgcolor: "action.hover" },
};

/** Project and workspace fields in the Local Task metadata sidebar. */
export function WorkspaceTaskLocationMetadata({
  task,
  details,
  onProjectNavigate,
  onWorkspaceNavigate,
  t,
}: WorkspaceTaskLocationMetadataProps) {
  const project = details?.project;
  const folderName = task.projectKind === "folder" ? task.projectName : undefined;

  return (
    <>
      <WorkspaceTaskMetadataField label={t("localTask.fields.project")}>
        {project ? (
          <ButtonBase
            data-testid="local-task-project-navigation"
            onClick={() => onProjectNavigate?.(project.id)}
            sx={NAVIGATION_ITEM_SX}
          >
            <Box
              data-testid="local-task-project-icon"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 16,
                height: 16,
                borderRadius: 0.5,
                bgcolor: project.color,
                color: "common.white",
                fontSize: 10,
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {renderProjectIcon(project.icon, 10)}
            </Box>
            <Typography variant="body2">{project.name}</Typography>
          </ButtonBase>
        ) : folderName ? (
          <Typography variant="body2">{folderName}</Typography>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {task.projectId === null && details?.workspaces.length === 0
              ? t("localTask.states.globalTask")
              : t("localTask.states.noValue")}
          </Typography>
        )}
      </WorkspaceTaskMetadataField>
      <WorkspaceTaskMetadataField label={t("localTask.fields.workspace")}>
        {(details?.workspaces.length ?? 0) > 0 ? (
          <Stack component="ul" spacing={0.25} sx={{ my: 0, p: 0, listStyle: "none" }}>
            {details?.workspaces.map((workspaceDisplay) => {
              const WorkspaceIcon =
                workspaceDisplay.kind === "local"
                  ? HiOutlineCube
                  : workspaceDisplay.kind === "folder"
                    ? LuFolder
                    : HiCubeTransparent;
              const isActive = workspaceDisplay.status === "active";
              return (
                <Box component="li" key={workspaceDisplay.id} sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                  {isActive ? (
                    <ButtonBase
                      data-testid="local-task-workspace-navigation"
                      onClick={() => onWorkspaceNavigate?.(workspaceDisplay.id, workspaceDisplay.projectId)}
                      sx={NAVIGATION_ITEM_SX}
                    >
                      <WorkspaceIcon data-testid="local-task-workspace-icon" size={16} />
                      <Typography variant="body2">{workspaceDisplay.name}</Typography>
                    </ButtonBase>
                  ) : (
                    <>
                      <WorkspaceIcon data-testid="local-task-workspace-icon" size={16} />
                      <Typography variant="body2">{workspaceDisplay.name}</Typography>
                    </>
                  )}
                  <Typography variant="caption" color="text.secondary">
                    {t(`localTask.workspaceStatus.${workspaceDisplay.status}`)}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t("localTask.states.noValue")}
          </Typography>
        )}
      </WorkspaceTaskMetadataField>
    </>
  );
}
