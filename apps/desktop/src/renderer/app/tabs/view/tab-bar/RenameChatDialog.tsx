import { TextField } from "@mui/material";
import { renameAgentSession } from "@renderer/domains/agent";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Tab } from "../../state/tab-list";

type Props = { tab: Tab; onClose: () => void };

/** Renames the agent chat a tab shows. The current title is selected on open; Enter saves, Escape cancels. */
export function RenameChatDialog({ tab, onClose }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(tab.title || t("tabs.untitled"));

  return (
    <FormDialog
      open
      title={t("tabs.renameDialog.title")}
      submitLabel={t("tabs.renameDialog.save")}
      canSubmit={Boolean(draft.trim())}
      maxWidth="xs"
      onSubmit={() => {
        renameAgentSession(tab.id, draft.trim(), { byUser: true });
        onClose();
      }}
      onClose={onClose}
    >
      <FormField label={t("tabs.renameDialog.label")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            fullWidth
            value={draft}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setDraft(event.target.value)}
          />
        )}
      </FormField>
    </FormDialog>
  );
}
