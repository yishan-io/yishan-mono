import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
} from "@mui/material";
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
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {entry.slug ? t("settings.memory.entries.editTitle") : t("settings.memory.entries.newTitle")}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack sx={{ alignItems: "center" }} direction="row" spacing={2}>
            <TextField
              select
              size="small"
              label={t("settings.memory.entries.type")}
              value={draft.type}
              onChange={(event) => setDraft({ ...draft, type: event.target.value })}
              sx={{ width: 180 }}
            >
              {MEMORY_ENTRY_TYPES.map((type) => (
                <MenuItem key={type} value={type}>
                  {t(`settings.memory.entries.types.${type}`)}
                </MenuItem>
              ))}
            </TextField>
            <FormControlLabel
              control={<Switch checked={draft.pinned} onChange={(_, pinned) => setDraft({ ...draft, pinned })} />}
              label={t("settings.memory.entries.pinned")}
            />
          </Stack>
          <TextField
            size="small"
            label={t("settings.memory.entries.titleLabel")}
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            fullWidth
          />
          <TextField
            label={t("settings.memory.entries.body")}
            value={draft.body}
            onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            multiline
            minRows={8}
            fullWidth
            slotProps={{ input: { sx: { fontFamily: "monospace", fontSize: 13 } } }}
          />
          {error ? <Alert severity="error">{getErrorMessage(error)}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        {onDelete ? (
          <Button color="error" disabled={pending} onClick={onDelete} sx={{ mr: "auto" }}>
            {t("settings.memory.entries.delete")}
          </Button>
        ) : null}
        <Button onClick={onClose}>{t("settings.memory.entries.cancel")}</Button>
        <Button variant="contained" disabled={!valid || pending} onClick={() => onSave(draft)}>
          {t("settings.memory.entries.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
