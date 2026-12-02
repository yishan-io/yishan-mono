import { Typography } from "@mui/material";
import type { ReactNode } from "react";
import { FormDialog } from "./FormDialog";

type Props = {
  open: boolean;
  title: string;
  description: string;
  /** Extra choices below the description. */
  children?: ReactNode;
  error?: string | null;
  confirmLabel: string;
  confirmColor?: "error" | "warning" | "primary";
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Asks the user to confirm one action. */
export function ConfirmDialog({
  open,
  title,
  description,
  children,
  error,
  confirmLabel,
  confirmColor,
  busy,
  onCancel,
  onConfirm,
}: Props) {
  return (
    <FormDialog
      open={open}
      title={title}
      error={error}
      submitLabel={confirmLabel}
      submitColor={confirmColor}
      busy={busy}
      maxWidth="xs"
      onSubmit={onConfirm}
      onClose={onCancel}
    >
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {description}
      </Typography>
      {children}
    </FormDialog>
  );
}
