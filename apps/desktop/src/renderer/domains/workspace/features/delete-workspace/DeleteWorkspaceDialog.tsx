import { Checkbox, FormControlLabel } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { closeWorkspace } from "../../commands/workspaceCloseCommand";
import { workspaceName } from "../../naming/workspaceDisplayNames";
import { getWorkspace } from "../../state/workspaceLookups";

type Props = {
  workspaceId: string;
  onClose: () => void;
};

/** Asks before closing one workspace, and whether to remove its branch too. Mount it to open it. */
export function DeleteWorkspaceDialog({ workspaceId, onClose }: Props) {
  const { t } = useTranslation();
  // Kept from the time the dialog opened: the workspace leaves the list while it closes.
  const [name] = useState(() => {
    const workspace = getWorkspace(workspaceId);
    return workspace ? workspaceName(workspace) : "";
  });
  const [removeBranch, setRemoveBranch] = useState(true);
  const { mutate, isPending, error } = useMutation({
    mutationFn: async () => closeWorkspace(workspaceId, { removeBranch }),
    onSuccess: onClose,
    onError: (cause) => console.error("Failed to close workspace", cause),
  });

  useDialogRegistration(true);

  return (
    <ConfirmDialog
      open
      title={t("workspace.actions.delete")}
      description={t("workspace.delete.confirm", { name })}
      confirmLabel={t("workspace.actions.delete")}
      confirmColor="error"
      error={error ? getErrorMessage(error) : null}
      busy={isPending}
      onCancel={onClose}
      onConfirm={() => mutate()}
    >
      <FormControlLabel
        control={<Checkbox checked={removeBranch} onChange={(event) => setRemoveBranch(event.target.checked)} />}
        label={t("workspace.delete.removeBranch")}
      />
    </ConfirmDialog>
  );
}
