import { Box, Typography } from "@mui/material";
import { FileTree } from "@renderer/domains/files";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { MetadataField } from "@renderer/ui/task/MetadataField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { refreshLocalTaskContext } from "../../commands/localTaskCommands";
import { useLocalTaskContext } from "../../hooks/useLocalTaskDetail";
import type { LocalTaskContextFileName } from "../../localTaskTypes";

type Props = {
  taskId: string;
  onOpen?: (fileName: LocalTaskContextFileName) => void;
};

/** The Task Context files the daemon reports for one Local Task. */
export function TaskContextFiles({ taskId, onOpen }: Props) {
  const { t } = useTranslation();
  const contextQuery = useLocalTaskContext(taskId);
  const context = contextQuery.data;
  const handleSelect = (path: string) => {
    const file = context?.files.find((contextFile) => contextFile.name === path);
    if (file) onOpen?.(file.name);
  };

  return (
    <>
      {contextQuery.isError ? (
        <ErrorRetryAlert
          message={getErrorMessage(contextQuery.error)}
          onRetry={() => void refreshLocalTaskContext(taskId)}
        />
      ) : null}
      {context ? (
        <MetadataField label={t("localTask.context.files")}>
          {context.files.length > 0 ? (
            <Box data-testid="task-context-file-tree" sx={{ height: 120 }}>
              <FileTree
                files={context.files.map((file) => file.name)}
                onSelectEntry={({ path, isDirectory }) => {
                  if (!isDirectory) handleSelect(path);
                }}
              />
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t("localTask.states.noValue")}
            </Typography>
          )}
        </MetadataField>
      ) : null}
    </>
  );
}
