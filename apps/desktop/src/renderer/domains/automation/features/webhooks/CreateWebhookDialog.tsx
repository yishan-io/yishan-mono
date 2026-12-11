import { TextField } from "@mui/material";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateWebhook } from "../../hooks/useWebhooks";
import { WebhookDetailsDialog } from "./WebhookDetailsDialog";

const KEY = "settings.eventSources.create";

/** The daemon's limit. */
const MAX_LABEL_LENGTH = 80;

/** Creates a webhook from a name, then shows its URL and its secret, once. */
export function CreateWebhookDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [label, setLabel] = useState("");
  const create = useCreateWebhook();

  if (create.data) {
    return <WebhookDetailsDialog webhook={create.data.webhook} secret={create.data.secret} onClose={onClose} />;
  }

  return (
    <FormDialog
      open
      title={t(`${KEY}.title`)}
      maxWidth="xs"
      error={create.error ? getErrorMessage(create.error) : null}
      submitLabel={t(`${KEY}.submit`)}
      canSubmit={label.trim() !== ""}
      busy={create.isPending}
      onSubmit={() => create.mutate(label.trim())}
      onClose={onClose}
    >
      <FormField label={t(`${KEY}.label`)} help={t(`${KEY}.labelHelp`)}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            fullWidth
            disabled={create.isPending}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder={t(`${KEY}.labelPlaceholder`)}
            slotProps={{ htmlInput: { maxLength: MAX_LABEL_LENGTH } }}
          />
        )}
      </FormField>
    </FormDialog>
  );
}
