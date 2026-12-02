import { Button, IconButton, Stack, TextField, Typography } from "@mui/material";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { LuPlus, LuTrash2 } from "react-icons/lu";
import { type ConfigDraft, createCommandDraft } from "./useConfigDraft";

type Props = {
  draft: ConfigDraft;
  isSaving: boolean;
  setDraft: Dispatch<SetStateAction<ConfigDraft>>;
};

export function CommandsSection({ draft, isSaving, setDraft }: Props) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="textSecondary">
        {t("project.config.commands")}
      </Typography>
      <Stack spacing={1}>
        {draft.commands.map((item, index) => (
          <Stack
            key={item.id}
            direction="row"
            spacing={1}
            sx={{
              alignItems: "center",
            }}
          >
            <TextField
              value={item.name}
              disabled={isSaving}
              onChange={(event) =>
                setDraft((previous) => ({
                  ...previous,
                  commands: previous.commands.map((entry, entryIndex) =>
                    entryIndex === index ? { ...entry, name: event.target.value } : entry,
                  ),
                }))
              }
              placeholder={t("project.config.commandName")}
              sx={{ width: 180 }}
            />
            <TextField
              value={item.command}
              disabled={isSaving}
              onChange={(event) =>
                setDraft((previous) => ({
                  ...previous,
                  commands: previous.commands.map((entry, entryIndex) =>
                    entryIndex === index ? { ...entry, command: event.target.value } : entry,
                  ),
                }))
              }
              placeholder={t("project.config.commandLine")}
              fullWidth
            />
            <IconButton
              aria-label={t("project.config.removeCommand")}
              disabled={isSaving}
              onClick={() =>
                setDraft((previous) => ({
                  ...previous,
                  commands: previous.commands.filter((_, entryIndex) => entryIndex !== index),
                }))
              }
            >
              <LuTrash2 size={14} />
            </IconButton>
          </Stack>
        ))}
        <Button
          size="small"
          variant="outlined"
          disabled={isSaving}
          startIcon={<LuPlus size={14} />}
          onClick={() =>
            setDraft((previous) => ({
              ...previous,
              commands: [...previous.commands, createCommandDraft("", "")],
            }))
          }
          sx={{ alignSelf: "flex-start" }}
        >
          {t("project.config.addCommand")}
        </Button>
      </Stack>
    </Stack>
  );
}
