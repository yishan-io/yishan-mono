import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { useTranslation } from "react-i18next";

type ProjectDeleteDialogViewProps = {
  open: boolean;
  repoName: string;
  isDeleting: boolean;
  errorMessage?: string;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Renders repository deletion confirmation dialog. */
export function ProjectDeleteDialogView({
  open,
  repoName,
  isDeleting,
  errorMessage,
  onCancel,
  onConfirm,
}: ProjectDeleteDialogViewProps) {
  const { t } = useTranslation();
  useDialogRegistration(open);

  return (
    <ConfirmDialog
      open={open}
      error={errorMessage}
      title={t("project.actions.delete")}
      description={t("project.delete.confirm", { name: repoName })}
      confirmLabel={
        isDeleting ? t("common.actions.deleting", { defaultValue: "Deleting..." }) : t("project.actions.delete")
      }
      confirmColor="error"
      busy={isDeleting}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
