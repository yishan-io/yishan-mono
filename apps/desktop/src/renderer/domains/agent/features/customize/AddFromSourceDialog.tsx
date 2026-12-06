import { TextField } from "@mui/material";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type AddFromSourceDialogProps = {
  /** Locale section that holds the dialog's texts. */
  texts: "settings.skills";
  install: (source: string) => Promise<unknown>;
  onClose: () => void;
  onInstalled: () => void;
};

/** Installs a skill or an extension from where the user says it is. */
export function AddFromSourceDialog({ texts, install, onClose, onInstalled }: AddFromSourceDialogProps) {
  const { t } = useTranslation();
  const [source, setSource] = useState("");
  const { mutate, isPending, error } = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const trimmed = source.trim();
      if (!trimmed) throw new Error(t(`${texts}.errors.sourceRequired`));
      await install(trimmed);
    },
    onSuccess: () => {
      onInstalled();
      onClose();
    },
  });

  return (
    <FormDialog
      open
      title={t(`${texts}.dialogs.add.title`)}
      error={error ? getErrorMessage(error) : null}
      submitLabel={t(`${texts}.dialogs.add.install`)}
      busy={isPending}
      onSubmit={mutate}
      onClose={onClose}
    >
      <FormField label={t(`${texts}.dialogs.add.sourceLabel`)} help={t(`${texts}.dialogs.add.description`)}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            fullWidth
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder={t(`${texts}.dialogs.add.placeholder`)}
          />
        )}
      </FormField>
    </FormDialog>
  );
}
