import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmationDialog } from "@renderer/ui/components/ConfirmationDialog";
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
    <ConfirmationDialog
      open={open}
      errorMessage={errorMessage}
      title={t("project.actions.delete")}
      description={t("project.delete.confirm", { name: repoName })}
      confirmLabel={
        isDeleting ? t("common.actions.deleting", { defaultValue: "Deleting..." }) : t("project.actions.delete")
      }
      cancelLabel={t("common.actions.cancel")}
      confirmColor="error"
      isSubmitting={isDeleting}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
