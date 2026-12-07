import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { useTranslation } from "react-i18next";
import { CreateProjectFields } from "./CreateProjectFields";
import { useCreateProjectForm } from "./useCreateProjectForm";

type Props = {
  open: boolean;
  onClose: () => void;
};

/** Adds a project from a local folder or a Git URL. The draft starts over each time the dialog opens. */
export function CreateProjectDialog({ open, onClose }: Props) {
  useDialogRegistration(open);
  return open ? <CreateProjectDialogForm onClose={onClose} /> : null;
}

function CreateProjectDialogForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const form = useCreateProjectForm({ onCreated: onClose });

  return (
    <FormDialog
      open
      title={t("project.actions.addRepository")}
      error={form.error}
      submitLabel={t("project.form.create")}
      canSubmit={!form.isCreateDisabled}
      busy={form.isCreating}
      onSubmit={form.handleCreateRepo}
      onClose={onClose}
    >
      <CreateProjectFields form={form} />
    </FormDialog>
  );
}
