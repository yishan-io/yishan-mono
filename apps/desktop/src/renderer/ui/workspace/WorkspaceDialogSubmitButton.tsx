import { Button, Typography } from "@mui/material";

type WorkspaceDialogSubmitButtonProps = {
  submitLabel: string;
  submitShortcutLabel: string;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
};

/** Renders the shared submit button for the workspace dialog. */
export function WorkspaceDialogSubmitButton({
  submitLabel,
  submitShortcutLabel,
  busy,
  disabled,
  onClick,
}: WorkspaceDialogSubmitButtonProps) {
  return (
    <Button
      size="medium"
      variant="contained"
      onClick={onClick}
      disabled={disabled}
      loading={busy}
      loadingPosition="start"
      startIcon={busy ? <span /> : undefined}
      sx={{ borderRadius: 2.5, py: 1, position: "relative", gap: 1 }}
    >
      <Typography component="span" sx={{ mx: "auto", fontWeight: 500 }}>
        {submitLabel}
      </Typography>
      <Typography component="span" variant="caption" sx={{ opacity: 0.7 }}>
        {submitShortcutLabel}
      </Typography>
    </Button>
  );
}
