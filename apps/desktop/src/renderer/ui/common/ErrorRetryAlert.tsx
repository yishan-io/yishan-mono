import { Alert, Button } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

type Props = {
  message: string | null | undefined;
  onRetry?: () => void;
  sx?: SxProps<Theme>;
};

/** Says that something failed to load and offers to try again. */
export function ErrorRetryAlert({ message, onRetry, sx }: Props) {
  const { t } = useTranslation();

  return (
    <Alert
      severity="error"
      sx={sx}
      action={
        <Button color="inherit" size="small" onClick={onRetry}>
          {t("common.actions.retry")}
        </Button>
      }
    >
      {message}
    </Alert>
  );
}
