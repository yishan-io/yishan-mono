import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteProject } from "../../commands/projectCommands";
import { getProject } from "../../state/projectLookups";

type Props = {
  projectId: string;
  onClose: () => void;
};

/** Asks before deleting one project. Mount it to open it. */
export function DeleteProjectDialog({ projectId, onClose }: Props) {
  const { t } = useTranslation();
  // Kept from the time the dialog opened: the project leaves the list while it is deleted.
  const [name] = useState(() => getProject(projectId)?.name ?? "");
  const { mutate, isPending, error } = useMutation({
    mutationFn: async () => deleteProject(projectId),
    onSuccess: onClose,
    onError: (cause) => console.error("Failed to delete project", cause),
  });

  useDialogRegistration(true);

  return (
    <ConfirmDialog
      open
      title={t("project.actions.delete")}
      description={t("project.delete.confirm", { name })}
      confirmLabel={
        isPending ? t("common.actions.deleting", { defaultValue: "Deleting..." }) : t("project.actions.delete")
      }
      confirmColor="error"
      error={error ? getErrorMessage(error) : null}
      busy={isPending}
      onCancel={onClose}
      onConfirm={() => mutate()}
    />
  );
}
