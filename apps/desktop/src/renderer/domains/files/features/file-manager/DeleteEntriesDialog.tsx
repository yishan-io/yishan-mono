import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { useTranslation } from "react-i18next";

type Props = {
  /** What to delete; empty while closed. */
  paths: string[];
  hasDirectory: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function DeleteEntriesDialog({ paths, hasDirectory, onConfirm, onCancel }: Props) {
  const { t } = useTranslation();
  useDialogRegistration(paths.length > 0);
  const single = hasDirectory ? "files.delete.confirmDirectory" : "files.delete.confirmFile";

  return (
    <ConfirmDialog
      open={paths.length > 0}
      title={t("files.actions.delete")}
      description={t(paths.length > 1 ? "files.delete.confirmMultiple" : single, {
        path: paths[0] ?? "",
        count: paths.length,
      })}
      confirmLabel={t("files.actions.delete")}
      confirmColor="error"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
