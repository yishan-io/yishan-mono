import { Box, Typography } from "@mui/material";
import { FileTree } from "@renderer/domains/files";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { MetadataField } from "@renderer/ui/task/MetadataField";
import type { ContextFile } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskContext } from "../../hooks/useLocalTaskDetail";
import { ContextDocumentDialog } from "./ContextDocumentDialog";

type Props = {
  taskId: string;
};

/** The Task Context files the daemon reports for one Local Task; selecting one shows it. */
export function ContextFiles({ taskId }: Props) {
  const { t } = useTranslation();
  const contextQuery = useLocalTaskContext(taskId);
  const context = contextQuery.data;
  const [openFile, setOpenFile] = useState<ContextFile["name"] | null>(null);
  const handleSelect = (path: string) => {
    const file = context?.files.find((contextFile) => contextFile.name === path);
    if (file) setOpenFile(file.name);
  };

  return (
    <>
      {contextQuery.isError ? (
        <ErrorRetryAlert message={getErrorMessage(contextQuery.error)} onRetry={() => void contextQuery.refetch()} />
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
            <Typography variant="body2" color="textSecondary">
              {t("localTask.states.noValue")}
            </Typography>
          )}
        </MetadataField>
      ) : null}
      {openFile ? (
        <ContextDocumentDialog taskId={taskId} fileName={openFile} onClose={() => setOpenFile(null)} />
      ) : null}
    </>
  );
}
