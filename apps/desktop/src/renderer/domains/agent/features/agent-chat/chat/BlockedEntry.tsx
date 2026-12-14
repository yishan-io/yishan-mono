import { Alert, Button, Stack } from "@mui/material";
import { useTranslation } from "react-i18next";

type Props = {
  message: string;
  /** What allowing it does, said on the button. */
  allowLabel: string;
  /** Why the last try to allow or dismiss it failed. */
  error?: string;
  busy: boolean;
  onAllow: () => void;
  onDismiss: () => void;
};

/** One thing the limits refused an agent, with a way to allow it from the chat. */
export function BlockedEntry({ message, allowLabel, error, busy, onAllow, onDismiss }: Props) {
  const { t } = useTranslation();
  return (
    <Alert
      severity="warning"
      variant="outlined"
      // A long domain or folder wraps in a narrow pane; the buttons do not.
      slotProps={{ message: { sx: { minWidth: 0, overflowWrap: "anywhere" } } }}
      action={
        <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0, whiteSpace: "nowrap" }}>
          <Button color="inherit" size="small" disabled={busy} onClick={onAllow}>
            {allowLabel}
          </Button>
          <Button color="inherit" size="small" disabled={busy} onClick={onDismiss}>
            {t("agentChat.blocked.dismiss")}
          </Button>
        </Stack>
      }
    >
      {error ? `${message} ${error}` : message}
    </Alert>
  );
}
