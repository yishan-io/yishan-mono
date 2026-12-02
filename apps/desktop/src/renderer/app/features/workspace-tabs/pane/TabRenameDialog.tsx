import { TextField } from "@mui/material";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  title: string;
  onSave: (title: string) => void;
  onClose: () => void;
};

/** Renames a tab. The current title is selected on open; Enter saves, Escape cancels. */
export function TabRenameDialog({ title, onSave, onClose }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(title);

  return (
    <FormDialog
      open
      title={t("tabs.renameDialog.title")}
      submitLabel={t("tabs.renameDialog.save")}
      canSubmit={Boolean(draft.trim())}
      maxWidth="xs"
      onSubmit={() => onSave(draft.trim())}
      onClose={onClose}
    >
      <TextField
        autoFocus
        fullWidth
        size="small"
        label={t("tabs.renameDialog.label")}
        value={draft}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value)}
      />
    </FormDialog>
  );
}
