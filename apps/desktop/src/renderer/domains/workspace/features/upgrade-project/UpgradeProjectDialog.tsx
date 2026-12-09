import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { upgradeProjectToGit } from "../../mutations/projectMutations";
import { useProject } from "../../queries/projectLookups";

type Props = {
  projectId: string;
  onClose: () => void;
};

/** Asks before upgrading a folder project to a Git project, and shows why the daemon refused. Mount it to open it. */
export function UpgradeProjectDialog({ projectId, onClose }: Props) {
  const { t } = useTranslation();
  const name = useProject(projectId)?.name ?? "";
  const { mutate, isPending, error } = useMutation({
    mutationFn: async () => upgradeProjectToGit(projectId),
    onSuccess: onClose,
  });

  useDialogRegistration(true);

  return (
    <ConfirmDialog
      open
      title={t("project.actions.upgradeToGit")}
      description={t("project.upgradeToGit.confirm", { name })}
      confirmLabel={isPending ? t("project.upgradeToGit.upgrading") : t("project.actions.upgradeToGit")}
      confirmColor="primary"
      error={error ? getErrorMessage(error) : null}
      busy={isPending}
      onCancel={onClose}
      onConfirm={() => mutate()}
    />
  );
}
