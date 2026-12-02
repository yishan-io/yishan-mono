import { Alert, Box, LinearProgress, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

type FileOperationState = {
  status: string;
  mode: string;
  processed: number;
  total: number;
  currentPath?: string;
};

type FileOperationStatusProps = {
  operationState: FileOperationState | null | undefined;
  operationError: string | null | undefined;
};

function getProgressValue(operation: FileOperationState): number {
  if (operation.total <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((operation.processed / operation.total) * 100));
}

/** Renders the file-operation progress bar and any persistent error banner. */
export function FileOperationStatus({ operationState, operationError }: FileOperationStatusProps) {
  const { t } = useTranslation();

  return (
    <>
      {operationState?.status === "running" ? (
        <Box
          sx={{
            px: 1.5,
            pt: 1,
            pb: 0.25,
            display: "flex",
            flexDirection: "column",
            gap: 0.5,
            flexShrink: 0,
          }}
        >
          <Typography
            variant="caption"
            data-testid="file-operation-progress-label"
            sx={{
              color: "text.secondary",
            }}
          >
            {t(operationState.currentPath ? "files.operations.progressWithPath" : "files.operations.progress", {
              mode: t(`files.operations.modes.${operationState.mode}`),
              processed: operationState.processed,
              total: operationState.total,
              path: operationState.currentPath,
            })}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={getProgressValue(operationState)}
            data-testid="file-operation-progress-bar"
          />
        </Box>
      ) : null}
      {operationError ? (
        <Box sx={{ px: 1.5, pt: 1, flexShrink: 0 }}>
          <Alert severity="error" data-testid="file-operation-error">
            {operationError}
          </Alert>
        </Box>
      ) : null}
    </>
  );
}
