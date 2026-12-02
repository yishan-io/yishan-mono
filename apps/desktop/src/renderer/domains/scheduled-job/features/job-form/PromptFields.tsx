import { Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { JobForm } from "./useJobForm";

const runbookLabelSx = { letterSpacing: "0.08em", fontWeight: 700 };

type Props = { form: JobForm; disabled: boolean };

/** Name and prompt of a scheduled job. */
export function PromptFields({ form: { draft, update }, disabled }: Props) {
  const { t } = useTranslation();

  return (
    <Stack spacing={1.25}>
      <TextField
        size="medium"
        autoFocus
        fullWidth
        disabled={disabled}
        value={draft.name}
        onChange={(event) => update({ name: event.target.value })}
        placeholder={t("scheduledJob.form.namePlaceholder")}
      />
      <Typography variant="caption" sx={[{ color: "text.secondary" }, runbookLabelSx]}>
        {t("scheduledJob.form.runbook")}
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {t("scheduledJob.form.runbookHint")}
      </Typography>
      <TextField
        size="medium"
        fullWidth
        multiline
        minRows={18}
        maxRows={24}
        disabled={disabled}
        value={draft.prompt}
        onChange={(event) => update({ prompt: event.target.value })}
        placeholder={t("scheduledJob.form.promptPlaceholder")}
      />
    </Stack>
  );
}
