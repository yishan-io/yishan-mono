import { Typography } from "@mui/material";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { Webhook } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useAutomationsQuery } from "../../hooks/useAutomations";
import { useRevokeWebhook } from "../../hooks/useWebhooks";

const KEY = "settings.eventSources.revoke";

type Props = { webhook: Webhook; onClose: () => void };

/** Asks before a webhook is revoked, naming the automations it starts. */
export function RevokeWebhookDialog({ webhook, onClose }: Props) {
  const { t } = useTranslation();
  const revoke = useRevokeWebhook();
  const automations = useAutomationsQuery().data ?? [];
  const users = automations.filter((automation) => automation.trigger.filters?.hookIds?.includes(webhook.id));

  return (
    <ConfirmDialog
      open
      title={t(`${KEY}.title`)}
      description={t(`${KEY}.description`, { name: webhook.label })}
      error={revoke.error ? getErrorMessage(revoke.error) : null}
      confirmLabel={t(`${KEY}.confirm`)}
      confirmColor="error"
      busy={revoke.isPending}
      onCancel={onClose}
      onConfirm={() => revoke.mutate(webhook.id, { onSuccess: onClose })}
    >
      {users.length > 0 ? (
        <Typography variant="body2">
          {t(`${KEY}.usedBy`, { names: users.map((automation) => automation.name).join(", ") })}
        </Typography>
      ) : null}
    </ConfirmDialog>
  );
}
