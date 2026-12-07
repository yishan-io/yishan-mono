import { Box, Button, MenuItem, Stack, TextField } from "@mui/material";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { SwitchField } from "@renderer/ui/common/SwitchField";
import type { MemoryEntryView } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export const MEMORY_ENTRY_TYPES = ["decision", "convention", "discovery", "preference"] as const;

/** What the dialog saves; an empty slug creates an entry. */
export type MemoryEntryDraft = Pick<MemoryEntryView, "slug" | "type" | "title" | "body" | "pinned">;

type Props = {
  /** The entry to edit, or a new draft. */
  entry: MemoryEntryDraft;
  error: unknown;
  pending: boolean;
  onSave: (draft: MemoryEntryDraft) => void;
  onDelete?: () => void;
  onClose: () => void;
};

/** Edits one memory entry: its type, title, body and whether it is pinned. */
export function MemoryEntryDialog({ entry, error, pending, onSave, onDelete, onClose }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(entry);
  const valid = draft.title.trim() !== "" && draft.body.trim() !== "";

  return (
    <FormDialog
      open
      title={entry.slug ? t("settings.memory.entries.editTitle") : t("settings.memory.entries.newTitle")}
      error={error ? getErrorMessage(error) : null}
      submitLabel={t("settings.memory.entries.save")}
      cancelLabel={t("settings.memory.entries.cancel")}
      canSubmit={valid}
      busy={pending}
      maxWidth="md"
      secondaryAction={
        onDelete ? (
          <Button color="error" disabled={pending} onClick={onDelete}>
            {t("settings.memory.entries.delete")}
          </Button>
        ) : undefined
      }
      onSubmit={() => onSave(draft)}
      onClose={onClose}
    >
      <Stack direction="row" spacing={2} sx={{ alignItems: "flex-end" }}>
        <Box sx={{ width: 180 }}>
          <FormField label={t("settings.memory.entries.type")}>
            {({ labelId }) => (
              <TextField
                select
                fullWidth
                value={draft.type}
                onChange={(event) => setDraft({ ...draft, type: event.target.value })}
                slotProps={{ select: { labelId } }}
              >
                {MEMORY_ENTRY_TYPES.map((type) => (
                  <MenuItem key={type} value={type}>
                    {t(`settings.memory.entries.types.${type}`)}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </FormField>
        </Box>
        <Box sx={{ flex: 1, pb: 0.25 }}>
          <SwitchField
            label={t("settings.memory.entries.pinned")}
            checked={draft.pinned}
            onChange={(pinned) => setDraft({ ...draft, pinned })}
          />
        </Box>
      </Stack>
      <FormField label={t("settings.memory.entries.titleLabel")}>
        {({ id }) => (
          <TextField
            id={id}
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            fullWidth
          />
        )}
      </FormField>
      <FormField label={t("settings.memory.entries.body")}>
        {({ id }) => (
          <TextField
            id={id}
            value={draft.body}
            onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            multiline
            minRows={8}
            fullWidth
            slotProps={{ input: { sx: { fontFamily: "monospace", fontSize: 13 } } }}
          />
        )}
      </FormField>
    </FormDialog>
  );
}
