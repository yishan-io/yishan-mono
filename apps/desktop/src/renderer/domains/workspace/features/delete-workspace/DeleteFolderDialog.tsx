import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { useTranslation } from "react-i18next";
import { useWorkspace } from "../../queries/workspaceLookups";
import { closeAndSelectNext } from "./closeAndSelectNext";

type Props = {
  workspaceId: string;
  onClose: () => void;
};

/** Asks before removing one local folder from Yishan; its files stay on disk. Mount it to open it. */
export function DeleteFolderDialog({ workspaceId, onClose }: Props) {
  const { t } = useTranslation();
  const name = useWorkspace(workspaceId)?.name ?? "";

  useDialogRegistration(true);

  return (
    <ConfirmDialog
      open
      title={t("workspace.actions.deleteFolder")}
      description={t("workspace.folder.deleteConfirm", { name })}
      confirmLabel={t("workspace.actions.deleteFolder")}
      confirmColor="error"
      onCancel={onClose}
      onConfirm={() => {
        onClose();
        closeAndSelectNext(workspaceId);
      }}
    />
  );
}
