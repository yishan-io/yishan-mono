import { Alert, Button, Stack } from "@mui/material";
import { useTranslation } from "react-i18next";

type Props = {
  message: string;
  /** How to allow it, said on the button; without one it cannot be allowed from the chat. */
  allow?: { label: string; onAllow: () => void };
  /** Why the last try to allow or dismiss it failed. */
  error?: string;
  busy: boolean;
  onDismiss: () => void;
};

/** One thing the limits refused an agent, with a way to allow it from the chat. */
export function BlockedEntry({ message, allow, error, busy, onDismiss }: Props) {
  const { t } = useTranslation();
  return (
    <Alert
      severity="warning"
      variant="outlined"
      // A long domain or folder wraps in a narrow pane; the buttons do not.
      slotProps={{ message: { sx: { minWidth: 0, overflowWrap: "anywhere" } } }}
      action={
        <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0, whiteSpace: "nowrap" }}>
          {allow ? (
            <Button color="inherit" size="small" disabled={busy} onClick={allow.onAllow}>
              {allow.label}
            </Button>
          ) : null}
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
