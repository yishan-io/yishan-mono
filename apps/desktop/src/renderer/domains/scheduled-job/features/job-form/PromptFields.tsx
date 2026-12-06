import { Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import type { JobForm } from "./useJobForm";

type Props = { form: JobForm; disabled: boolean };

/** Name and prompt of a scheduled job. */
export function PromptFields({ form: { draft, update }, disabled }: Props) {
  const { t } = useTranslation();

  return (
    <Stack spacing={2}>
      <FormField label={t("scheduledJob.form.name")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            fullWidth
            disabled={disabled}
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
            placeholder={t("scheduledJob.form.namePlaceholder")}
          />
        )}
      </FormField>
      <FormField label={t("scheduledJob.form.prompt")} help={t("scheduledJob.form.runbookHint")}>
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            multiline
            minRows={18}
            maxRows={24}
            disabled={disabled}
            value={draft.prompt}
            onChange={(event) => update({ prompt: event.target.value })}
            placeholder={t("scheduledJob.form.promptPlaceholder")}
          />
        )}
      </FormField>
    </Stack>
  );
}
