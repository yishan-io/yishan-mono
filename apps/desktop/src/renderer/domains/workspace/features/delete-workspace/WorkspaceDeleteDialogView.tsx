import { Checkbox, FormControlLabel } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { useTranslation } from "react-i18next";

type WorkspaceDeleteDialogViewProps = {
  open: boolean;
  workspaceName: string;
  allowRemoveBranch: boolean;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onAllowRemoveBranchChange: (nextValue: boolean) => void;
};

/** Renders workspace deletion confirmation dialog with optional branch removal toggle. */
export function WorkspaceDeleteDialogView({
  open,
  workspaceName,
  allowRemoveBranch,
  isDeleting,
  onCancel,
  onConfirm,
  onAllowRemoveBranchChange,
}: WorkspaceDeleteDialogViewProps) {
  const { t } = useTranslation();
  useDialogRegistration(open);

  return (
    <ConfirmDialog
      open={open}
      title={t("workspace.actions.delete")}
      description={t("workspace.delete.confirm", { name: workspaceName })}
      confirmLabel={t("workspace.actions.delete")}
      confirmColor="error"
      busy={isDeleting}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <FormControlLabel
        control={
          <Checkbox
            checked={allowRemoveBranch}
            onChange={(event) => {
              onAllowRemoveBranchChange(event.target.checked);
            }}
          />
        }
        label={t("workspace.delete.removeBranch")}
      />
    </ConfirmDialog>
  );
}
