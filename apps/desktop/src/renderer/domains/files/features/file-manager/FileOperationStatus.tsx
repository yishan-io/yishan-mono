import { Alert, Box, LinearProgress, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { OperationMode } from "./operations/useOperationRunner";

type Props = {
  runningMode: OperationMode | null;
  error: string | null;
  onDismissError: () => void;
};

/** The running file operation, and the failure of the last one. */
export function FileOperationStatus({ runningMode, error, onDismissError }: Props) {
  const { t } = useTranslation();

  return (
    <>
      {runningMode ? (
        <Box sx={{ px: 1.5, pt: 1, pb: 0.25, display: "flex", flexDirection: "column", gap: 0.5, flexShrink: 0 }}>
          <Typography variant="caption" color="textSecondary">
            {t(`files.operations.modes.${runningMode}`)}
          </Typography>
          <LinearProgress />
        </Box>
      ) : null}
      {error ? (
        <Box sx={{ px: 1.5, pt: 1, flexShrink: 0 }}>
          <Alert severity="error" onClose={onDismissError} data-testid="file-operation-error">
            {error}
          </Alert>
        </Box>
      ) : null}
    </>
  );
}
