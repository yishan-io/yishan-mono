import { Stack, TextField } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { ColorField } from "@renderer/ui/project/ColorField";
import { IconField } from "@renderer/ui/project/IconField";
import { DEFAULT_PROJECT_ICON_ID } from "@renderer/ui/project/projectIconPresets";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type FolderChanges, updateFolder } from "../../mutations/workspaceMutations";

type Props = {
  folder: WorkspaceRecord;
  onClose: () => void;
};

/** The dialog that sets a local folder's name, icon and color. */
export function EditFolderDialog({ folder, onClose }: Props) {
  const { t } = useTranslation();
  useDialogRegistration(true);
  const [nameDraft, setName] = useState(folder.name);
  const [icon, setIcon] = useState(folder.icon || DEFAULT_PROJECT_ICON_ID);
  const [color, setColor] = useState(folder.color ?? "");
  const name = nameDraft.trim();

  // Without a color the icon shows on its own; a folder without a stored icon shows the folder icon.
  const changes: FolderChanges = {};
  if (name !== folder.name) changes.name = name;
  if (icon !== (folder.icon || DEFAULT_PROJECT_ICON_ID)) changes.icon = icon;
  if (color !== (folder.color ?? "")) changes.color = color;
  const hasChanges = Object.keys(changes).length > 0;

  const { mutate, isPending, error } = useMutation({
    mutationFn: () => updateFolder(folder.id, changes),
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      title={t("workspace.folder.title")}
      submitLabel={t("common.actions.save")}
      canSubmit={Boolean(name) && hasChanges && !isPending}
      busy={isPending}
      error={error && getErrorMessage(error)}
      onSubmit={() => mutate()}
      onClose={onClose}
    >
      <Stack spacing={2}>
        <FormField label={t("workspace.folder.name")}>
          {({ id }) => (
            <TextField
              id={id}
              autoFocus
              disabled={isPending}
              value={nameDraft}
              onChange={(event) => setName(event.target.value)}
              fullWidth
            />
          )}
        </FormField>
        <Stack direction="row" spacing={2}>
          <IconField label={t("workspace.folder.icon")} icon={icon} disabled={isPending} onChange={setIcon} />
          <ColorField
            label={t("workspace.folder.color")}
            color={color}
            allowNone
            disabled={isPending}
            onChange={setColor}
          />
        </Stack>
      </Stack>
    </FormDialog>
  );
}
