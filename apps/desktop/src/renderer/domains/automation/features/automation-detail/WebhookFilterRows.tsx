import { Typography } from "@mui/material";
import type { AutomationTriggerFilters } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useWebhooksQuery } from "../../hooks/useWebhooks";
import { ChipsRow } from "./ChipsRow";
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
      <ChipsRow
        label={t("automation.form.eventTypes")}
        values={eventTypes}
        emptyLabel={t("automation.detail.allEventTypes")}
      />
    </>
  );
}
