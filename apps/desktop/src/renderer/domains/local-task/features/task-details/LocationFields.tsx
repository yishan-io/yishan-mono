import { Box, ButtonBase, Stack, Typography } from "@mui/material";
import { getWorkspaces, workspaceStore } from "@renderer/domains/workspace";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { ProjectLabel } from "@renderer/ui/project/ProjectLabel";
import { MetadataField } from "@renderer/ui/task/MetadataField";
import { PrimaryWorkspaceIcon, WorkspaceIcon } from "@renderer/ui/workspace/workspaceIcons";
import type { Task } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { LuFolder } from "react-icons/lu";
import { useLocalTaskDetails } from "../../hooks/useLocalTaskDetail";

type Props = { task: Task };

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
export function LocationFields({ task }: Props) {
  const { t } = useTranslation();
  const detailsQuery = useLocalTaskDetails(task.id);
  const details = detailsQuery.data;
  const project = details?.project;
  const folderName = task.projectKind === "folder" ? task.projectName : undefined;

  return (
    <>
      {detailsQuery.isError ? (
        <ErrorRetryAlert message={getErrorMessage(detailsQuery.error)} onRetry={() => void detailsQuery.refetch()} />
      ) : null}
      <MetadataField label={t("localTask.fields.project")}>
        {project ? (
          <ButtonBase
            data-testid="local-task-project-navigation"
            onClick={() => selectPrimaryWorkspace(project.id)}
            sx={NAVIGATION_ITEM_SX}
          >
            <ProjectLabel
              name={project.name}
              icon={project.icon}
              color={project.color}
              iconTestId="local-task-project-icon"
            />
          </ButtonBase>
        ) : folderName ? (
          <Typography variant="body2">{folderName}</Typography>
        ) : (
          <Typography variant="body2" color="textSecondary">
            {task.projectId === null && details?.workspaces.length === 0
              ? t("localTask.states.globalTask")
              : t("localTask.states.noValue")}
          </Typography>
        )}
      </MetadataField>
      <MetadataField label={t("localTask.fields.workspace")}>
        {(details?.workspaces.length ?? 0) > 0 ? (
          <Stack component="ul" spacing={0.25} sx={{ my: 0, p: 0, listStyle: "none" }}>
            {details?.workspaces.map((workspaceDisplay) => {
              const KindIcon =
                workspaceDisplay.kind === "local"
                  ? PrimaryWorkspaceIcon
                  : workspaceDisplay.kind === "folder"
                    ? LuFolder
                    : WorkspaceIcon;
              const isActive = workspaceDisplay.status === "active";
              return (
                <Box component="li" key={workspaceDisplay.id} sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                  {isActive ? (
                    <ButtonBase
                      data-testid="local-task-workspace-navigation"
                      onClick={() =>
                        workspaceStore.getState().activateWorkspace({
                          workspaceId: workspaceDisplay.id,
                          projectId: workspaceDisplay.projectId,
                        })
                      }
                      sx={NAVIGATION_ITEM_SX}
                    >
                      <KindIcon data-testid="local-task-workspace-icon" size={16} />
                      <Typography variant="body2">{workspaceDisplay.name}</Typography>
                    </ButtonBase>
                  ) : (
                    <>
                      <KindIcon data-testid="local-task-workspace-icon" size={16} />
                      <Typography variant="body2">{workspaceDisplay.name}</Typography>
                    </>
                  )}
                  <Typography variant="caption" color="textSecondary">
                    {t(`localTask.workspaceStatus.${workspaceDisplay.status}`)}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        ) : (
          <Typography variant="body2" color="textSecondary">
            {t("localTask.states.noValue")}
          </Typography>
        )}
      </MetadataField>
    </>
  );
}

/** Selects a project's primary workspace; one that is not loaded leaves the selection alone. */
function selectPrimaryWorkspace(projectId: string): void {
  const primary = getWorkspaces().find(
    (workspace) => workspace.kind === "primary" && workspace.projectId === projectId,
  );
  if (primary) workspaceStore.getState().activateWorkspace({ workspaceId: primary.id, projectId });
}
