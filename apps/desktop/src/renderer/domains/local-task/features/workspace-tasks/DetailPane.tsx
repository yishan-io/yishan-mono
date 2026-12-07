import { Box } from "@mui/material";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { useLocalTask } from "../../hooks/useLocalTaskDetail";
import { TaskDetails } from "../task-details/TaskDetails";
import { DetailHeader } from "./DetailHeader";

type Props = {
  taskId: string;
  onBack: () => void;
};

/** One linked task's details in the workspace tasks pane. */
export function DetailPane({ taskId, onBack }: Props) {
  const { t } = useTranslation();
  const taskQuery = useLocalTask(taskId);
  const task = taskQuery.data;

  return (
    <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
      <DetailHeader task={task} onBack={onBack} />
      {task ? (
        <TaskDetails task={task} layout="stacked" />
      ) : taskQuery.isError ? (
        <ErrorRetryAlert message={getErrorMessage(taskQuery.error)} onRetry={() => void taskQuery.refetch()} />
      ) : (
        <CenteredSpinner label={t("localTask.states.loading")} />
      )}
    </Box>
  );
}
