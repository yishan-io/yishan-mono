import { Box, Stack, TextField, Typography } from "@mui/material";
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
      <Box>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1,
          }}
        >
          {t("project.config.setupScript")}
        </Typography>
        <TextField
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
          placeholder={t("project.config.setupScriptHint")}
        />
      </Box>
      <Box>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1,
          }}
        >
          {t("project.config.postScript")}
        </Typography>
        <TextField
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
          placeholder={t("project.config.postScriptHint")}
        />
      </Box>
    </Stack>
  );
}
