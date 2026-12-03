import { Checkbox, FormControlLabel } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { closeWorkspace } from "../../commands/closeWorkspace";
import { workspaceName } from "../../display/workspaceDisplayNames";
import { useWorkspace } from "../../state/workspaceLookups";

type Props = {
  workspaceId: string;
  onClose: () => void;
};

/** Asks before closing one workspace, and whether to remove its branch too. Mount it to open it. */
export function DeleteWorkspaceDialog({ workspaceId, onClose }: Props) {
  const { t } = useTranslation();
  const workspace = useWorkspace(workspaceId);
  const name = workspace ? workspaceName(workspace) : "";
  const [removeBranch, setRemoveBranch] = useState(true);

  useDialogRegistration(true);

  return (
    <ConfirmDialog
      open
      title={t("workspace.actions.delete")}
      description={t("workspace.delete.confirm", { name })}
      confirmLabel={t("workspace.actions.delete")}
      confirmColor="error"
      onCancel={onClose}
      onConfirm={() => {
        onClose();
        closeWorkspace(workspaceId, { removeBranch });
      }}
    >
      <FormControlLabel
        control={<Checkbox checked={removeBranch} onChange={(event) => setRemoveBranch(event.target.checked)} />}
        label={t("workspace.delete.removeBranch")}
      />
    </ConfirmDialog>
  );
}
