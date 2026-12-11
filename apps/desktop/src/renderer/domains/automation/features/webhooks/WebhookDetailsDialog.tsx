import { Alert, Button, Stack, Typography } from "@mui/material";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import type { Webhook } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { CopyField } from "./CopyField";
import { signedRequestExample } from "./signedRequestExample";

const KEY = "settings.eventSources.details";

type Props = {
  webhook: Webhook;
  /** Only right after the webhook was created: the daemon never returns it again. */
  secret?: string;
  onClose: () => void;
};

/** How to send to a webhook: its URL, its secret while it is new, and a signed example request. */
export function WebhookDetailsDialog({ webhook, secret, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <ContentDialog
      open
      size="sm"
      title={webhook.label}
      actions={<Button onClick={onClose}>{t(secret ? `${KEY}.saved` : "common.actions.close")}</Button>}
      onClose={onClose}
    >
      <Stack spacing={2}>
        {secret ? <Alert severity="warning">{t(`${KEY}.secretOnce`)}</Alert> : null}
        <CopyField label={t(`${KEY}.url`)} value={webhook.url} />
        {secret ? <CopyField label={t(`${KEY}.secret`)} value={secret} /> : null}
        <Typography variant="body2" color="textSecondary">
          {t(`${KEY}.signing`)}
        </Typography>
        <CopyField
          label={t(`${KEY}.example`)}
          value={signedRequestExample(webhook.url)}
          help={t(`${KEY}.deliveryHelp`)}
        />
      </Stack>
    </ContentDialog>
  );
}
