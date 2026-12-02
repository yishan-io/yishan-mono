import { Box, CircularProgress } from "@mui/material";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { openLocalTaskContextFile } from "../../commands/localTaskCommands";
import { useLocalTask } from "../../hooks/useLocalTaskDetail";
import { WorkspaceTaskDetailHeader } from "./WorkspaceTaskDetailHeader";
import { WorkspaceTaskDetails } from "./WorkspaceTaskDetails";

type Props = {
  taskId: string;
  workspaceId: string;
  onBack: () => void;
};

/** One linked task's details in the workspace tasks pane. */
export function WorkspaceTaskDetailPane({ taskId, workspaceId, onBack }: Props) {
  const { t } = useTranslation();
  const taskQuery = useLocalTask(taskId);
  const task = taskQuery.data;

  return (
    <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
      <WorkspaceTaskDetailHeader task={task} onBack={onBack} />
      {task ? (
        <WorkspaceTaskDetails
          task={task}
          layout="stacked"
          onContextFileOpen={(fileName) => openLocalTaskContextFile(workspaceId, taskId, fileName)}
        />
      ) : taskQuery.isError ? (
        <ErrorRetryAlert message={getErrorMessage(taskQuery.error)} onRetry={() => void taskQuery.refetch()} />
      ) : (
        <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
          <CircularProgress size={24} aria-label={t("localTask.states.loading")} />
        </Box>
      )}
    </Box>
  );
}
