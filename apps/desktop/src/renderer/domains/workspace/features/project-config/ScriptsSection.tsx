import { Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import type { ConfigDraft } from "./useConfigDraft";

type Props = {
  draft: ConfigDraft;
  isSaving: boolean;
  setDraft: Dispatch<SetStateAction<ConfigDraft>>;
};

export function ScriptsSection({ draft, isSaving, setDraft }: Props) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2}>
      <FormField label={t("project.config.setupScript")} help={t("project.config.setupScriptHint")}>
        {({ id }) => (
          <TextField
            id={id}
            multiline
            minRows={3}
            value={draft.setupScript}
            disabled={isSaving}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                setupScript: event.target.value,
              }))
            }
            fullWidth
          />
        )}
      </FormField>
      <FormField label={t("project.config.postScript")} help={t("project.config.postScriptHint")}>
        {({ id }) => (
          <TextField
            id={id}
            multiline
            minRows={3}
            value={draft.postScript}
            disabled={isSaving}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                postScript: event.target.value,
              }))
            }
            fullWidth
          />
        )}
      </FormField>
    </Stack>
  );
}
