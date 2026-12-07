import { TextField } from "@mui/material";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { updateProjectConfig } from "../../mutations/projectMutations";

type Props = {
  project: ProjectWithWorkspaces;
  onClose: () => void;
};

/** Adds one command to a project's config; a command that already exists just closes the dialog. */
export function AddCommandDialog({ project, onClose }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const added = { name: name.trim(), command: command.trim() };

  const save = async () => {
    const existing = (project.commands ?? []).filter((item) => item.name.trim() && item.command.trim());
    if (existing.some((item) => item.name.trim() === added.name || item.command.trim() === added.command)) {
      onClose();
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await updateProjectConfig(project.id, {
        name: project.name,
        contextEnabled: project.contextEnabled,
        icon: project.icon ?? undefined,
        color: project.color ?? undefined,
        setupScript: project.setupScript ?? "",
        postScript: project.postScript ?? "",
        commands: [...existing, added],
      });
      onClose();
    } catch (saveError) {
      console.error("Failed to add project command", saveError);
      setError(getErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <FormDialog
      open
      title={t("project.commands.dialogTitle")}
      error={error}
      submitLabel={t("project.commands.submit")}
      canSubmit={Boolean(added.name && added.command)}
      busy={isSaving}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <FormField label={t("project.commands.nameLabel")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            fullWidth
            value={name}
            disabled={isSaving}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("project.commands.namePlaceholder")}
          />
        )}
      </FormField>
      <FormField label={t("project.commands.commandLabel")}>
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            value={command}
            disabled={isSaving}
            onChange={(event) => setCommand(event.target.value)}
            placeholder={t("project.commands.commandPlaceholder")}
          />
        )}
      </FormField>
    </FormDialog>
  );
}
