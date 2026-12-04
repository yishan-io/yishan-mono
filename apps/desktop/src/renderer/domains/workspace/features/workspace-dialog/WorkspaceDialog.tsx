import { Alert, Dialog, DialogContent, DialogTitle, Stack } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { getRendererPlatform } from "@renderer/platform/platform";
import { WorkspaceDialogSubmitButton } from "@renderer/ui/workspace/WorkspaceDialogSubmitButton";
import type { KeyboardEvent, ReactNode } from "react";

type Props = {
  title: string;
  children: ReactNode;
  submitLabel: string;
  canSubmit: boolean;
  /** True while the submission runs: the dialog cannot be closed. */
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
};

/** The frame of the create and rename dialogs. Cmd/Ctrl+Enter submits. */
export function WorkspaceDialog({ title, children, submitLabel, canSubmit, busy, error, onSubmit, onClose }: Props) {
  useDialogRegistration(true);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || !canSubmit) return;
    event.preventDefault();
    onSubmit();
  };

  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      onKeyDown={handleKeyDown}
      fullWidth
      maxWidth="sm"
      slotProps={{ paper: { sx: { borderRadius: 3 } } }}
    >
      <DialogTitle sx={{ pb: 1 }}>{title}</DialogTitle>
      <DialogContent sx={{ p: 2.5 }}>
        <Stack spacing={2}>
          {children}
          {error ? <Alert severity="error">{error}</Alert> : null}
          <WorkspaceDialogSubmitButton
            submitLabel={submitLabel}
            submitShortcutLabel={getRendererPlatform() === "darwin" ? "⌘↵" : "Ctrl+↵"}
            busy={busy}
            disabled={!canSubmit}
            onClick={onSubmit}
          />
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
