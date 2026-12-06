import {
  Alert,
  Box,
  Button,
  type ButtonProps,
  Dialog,
  DialogActions,
  DialogContent,
  type DialogProps,
  DialogTitle,
} from "@mui/material";
import { type KeyboardEvent, type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  open: boolean;
  title: ReactNode;
  children: ReactNode;
  error?: string | null;
  /** The submit button's label; leave it out for a dialog whose only way forward is in `extraActions`. */
  submitLabel?: string;
  submitColor?: ButtonProps["color"];
  /** False while the form cannot be submitted yet. */
  canSubmit?: boolean;
  /** True while the submission runs: the dialog cannot be closed or submitted again. */
  busy?: boolean;
  maxWidth?: DialogProps["maxWidth"];
  /**
   * "enter" (default) submits on Enter in a one-line field. "mod-enter" submits only on Cmd/Ctrl+Enter
   * and shows that shortcut on the submit button, for forms whose fields use Enter themselves.
   */
  submitKey?: "enter" | "mod-enter";
  /** Label for Cmd/Ctrl+Enter on this platform, shown on the submit button when `submitKey` is "mod-enter". */
  submitShortcutLabel?: string;
  /** A button at the far left of the actions, such as a delete. */
  secondaryAction?: ReactNode;
  /** Buttons between cancel and submit. */
  extraActions?: ReactNode;
  cancelLabel?: string;
  /** True to drop the content's padding and gap, for content that draws its own layout. */
  flush?: boolean;
  onSubmit: () => void;
  onClose: () => void;
};

/** A dialog with a title, stacked content, an error line, and cancel and submit buttons. */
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
  submitKey = "enter",
  submitShortcutLabel,
  secondaryAction,
  extraActions,
  cancelLabel,
  flush = false,
  onSubmit,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  const submit = () => {
    if (canSubmit && !busy) onSubmit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (submitKey !== "mod-enter" || event.key !== "Enter") return;
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      submit();
      return;
    }
    // Plain Enter in a one-line field would submit the form natively.
    if (event.target instanceof HTMLInputElement) event.preventDefault();
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth={maxWidth}
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
      slotProps={{
        paper: {
          component: "form",
          noValidate: true,
          onSubmit: (event: React.SubmitEvent) => {
            event.preventDefault();
            // A dialog opened from inside another form must not submit that form too.
            event.stopPropagation();
            submit();
          },
        } as NonNullable<DialogProps["slotProps"]>["paper"],
      }}
    >
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <DialogContent
        sx={
          flush
            ? { p: 0, display: "flex", flexDirection: "column" }
            : { display: "flex", flexDirection: "column", gap: 2 }
        }
      >
        {children}
        {error ? (
          <Alert severity="error" sx={flush ? { mx: 2.5, my: 1.5 } : undefined}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        {secondaryAction ? <Box sx={{ mr: "auto", display: "flex" }}>{secondaryAction}</Box> : null}
        <Button color="inherit" onClick={onClose} disabled={busy}>
          {cancelLabel ?? t("common.actions.cancel")}
        </Button>
        {extraActions}
        {submitLabel ? (
          <Button
            type="submit"
            variant="contained"
            color={submitColor}
            disabled={!canSubmit}
            loading={busy}
            data-testid="dialog-submit"
          >
            {submitLabel}
            {submitKey === "mod-enter" && submitShortcutLabel ? (
              <Box
                component="kbd"
                sx={{
                  ml: 1,
                  display: "inline-flex",
                  alignItems: "center",
                  alignSelf: "center",
                  fontFamily: "inherit",
                  fontSize: "0.75rem",
                  lineHeight: 1,
                  // ⌘ and ↵ sit off the text's middle at a normal line height; a one-line box centers them.
                  letterSpacing: "0.05em",
                  opacity: 0.7,
                }}
              >
                {submitShortcutLabel}
              </Box>
            ) : null}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}
