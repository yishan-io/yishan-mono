import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { formatHotkeyLabel, getHotkeyPlatform } from "@renderer/shortcuts/hotkeys";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import type { ReactNode } from "react";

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

/** The frame of the create and rename dialogs. Cmd/Ctrl+Enter submits; Enter stays with the branch picker. */
export function WorkspaceDialog({ title, children, submitLabel, canSubmit, busy, error, onSubmit, onClose }: Props) {
  useDialogRegistration(true);

  return (
    <FormDialog
      open
      title={title}
      error={error}
      submitLabel={submitLabel}
      canSubmit={canSubmit}
      busy={busy}
      submitKey="mod-enter"
      submitShortcutLabel={formatHotkeyLabel("Mod+Enter", getHotkeyPlatform())}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      {children}
    </FormDialog>
  );
}
