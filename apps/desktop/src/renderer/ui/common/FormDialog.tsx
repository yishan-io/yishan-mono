import {
  Alert,
  Button,
  type ButtonProps,
  Dialog,
  DialogActions,
  DialogContent,
  type DialogProps,
  DialogTitle,
} from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  open: boolean;
  title: ReactNode;
  children: ReactNode;
  error?: string | null;
  submitLabel: string;
  submitColor?: ButtonProps["color"];
  /** False while the form cannot be submitted yet. */
  canSubmit?: boolean;
  /** True while the submission runs: the dialog cannot be closed or submitted again. */
  busy?: boolean;
  maxWidth?: DialogProps["maxWidth"];
  onSubmit: () => void;
  onClose: () => void;
};

/** A dialog with a title, stacked content, an error line, and cancel and submit buttons. Enter submits. */
export function FormDialog({
  open,
  title,
  children,
  error,
  submitLabel,
  submitColor = "primary",
  canSubmit = true,
  busy = false,
  maxWidth = "sm",
  onSubmit,
  onClose,
}: Props) {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth={maxWidth}
      slotProps={{
        paper: {
          component: "form",
          noValidate: true,
          onSubmit: (event: React.SubmitEvent) => {
            event.preventDefault();
            // A dialog opened from inside another form must not submit that form too.
            event.stopPropagation();
            if (canSubmit && !busy) onSubmit();
          },
        } as NonNullable<DialogProps["slotProps"]>["paper"],
      }}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "12px !important" }}>
        {children}
        {error ? <Alert severity="error">{error}</Alert> : null}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={busy}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          type="submit"
          variant="contained"
          color={submitColor}
          disabled={!canSubmit}
          loading={busy}
          data-testid="dialog-submit"
        >
          {submitLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
