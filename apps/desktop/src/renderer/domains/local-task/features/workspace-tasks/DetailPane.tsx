import { Box, CircularProgress } from "@mui/material";
import { openWorkspaceFile } from "@renderer/domains/files";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { useLocalTask } from "../../hooks/useLocalTaskDetail";
import { TaskDetails } from "../task-details/TaskDetails";
import { DetailHeader } from "./DetailHeader";

const TASK_CONTEXT_ROOT = ".my-context/task-context";

type Props = {
  taskId: string;
  workspaceId: string;
  onBack: () => void;
};

/** One linked task's details in the workspace tasks pane. */
export function DetailPane({ taskId, workspaceId, onBack }: Props) {
  const { t } = useTranslation();
  const taskQuery = useLocalTask(taskId);
  const task = taskQuery.data;

  return (
    <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
      <DetailHeader task={task} onBack={onBack} />
      {task ? (
        <TaskDetails
          task={task}
          layout="stacked"
          onContextFileOpen={(fileName) =>
            openWorkspaceFile({ workspaceId, path: `${TASK_CONTEXT_ROOT}/${taskId}/${fileName}` })
          }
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
