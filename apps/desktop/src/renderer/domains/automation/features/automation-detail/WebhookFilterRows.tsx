import { Box, Chip, Typography } from "@mui/material";
import type { AutomationTriggerFilters } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useWebhooksQuery } from "../../hooks/useWebhooks";
import { FieldRow } from "./FieldRow";

type Props = { filters: AutomationTriggerFilters };

/** The webhooks that start an automation, by name (a revoked one starts nothing any more), and its event types. */
export function WebhookFilterRows({ filters: { hookIds = [], eventTypes = [] } }: Props) {
  const { t } = useTranslation();
  const { data: webhooks } = useWebhooksQuery();

  return (
    <>
      <FieldRow label={t("automation.form.webhooks")}>
        {webhooks ? (
          hookIds.map((hookId) => {
            const webhook = webhooks.find((item) => item.id === hookId);
            return (
              <Typography key={hookId} variant="body2" color={webhook ? "textPrimary" : "warning"}>
                {webhook?.label ?? t("automation.trigger.revokedWebhook")}
              </Typography>
            );
          })
        ) : (
          <Typography variant="body2" color="textDisabled">
            —
          </Typography>
        )}
      </FieldRow>
      <FieldRow label={t("automation.form.eventTypes")}>
        {eventTypes.length > 0 ? (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
            {eventTypes.map((eventType) => (
              <Chip key={eventType} size="small" variant="outlined" label={eventType} />
            ))}
          </Box>
        ) : (
          <Typography variant="body2">{t("automation.detail.allEventTypes")}</Typography>
        )}
      </FieldRow>
    </>
  );
}
