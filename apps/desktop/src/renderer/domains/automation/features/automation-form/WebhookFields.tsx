import { Autocomplete, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { useWebhooksQuery } from "../../hooks/useWebhooks";
import { EventTypesField } from "./EventTypesField";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** A webhook trigger: the webhooks whose requests start the automation, and the event types it is limited to. */
export function WebhookFields({ form: { draft, update }, disabled }: Props) {
  const { t } = useTranslation();
  const { data: webhooks, error } = useWebhooksQuery();
  const labels = new Map(webhooks?.map((webhook) => [webhook.id, webhook.label]));
  // Only a loaded list can tell that a webhook is gone.
  const labelOf = (id: string) => labels.get(id) ?? (webhooks ? t("automation.trigger.revokedWebhook") : id);

  return (
    <>
      <FormField
        label={t("automation.form.webhooks")}
        help={t(webhooks?.length === 0 ? "automation.form.noWebhooks" : "automation.form.webhooksHelp")}
        error={error ? getErrorMessage(error) : null}
      >
        {({ id }) => (
          <Autocomplete
            id={id}
            multiple
            filterSelectedOptions
            disableCloseOnSelect
            disabled={disabled || !webhooks}
            options={[...labels.keys()]}
            value={draft.hookIds}
            getOptionLabel={labelOf}
            getOptionKey={(hookId) => hookId}
            // The daemon refuses a revoked webhook, so a changed choice leaves it out.
            onChange={(_event, hookIds) => update({ hookIds: hookIds.filter((hookId) => labels.has(hookId)) })}
            renderInput={(params) => <TextField {...params} />}
          />
        )}
      </FormField>
      <EventTypesField
        hookIds={draft.hookIds}
        value={draft.eventTypes}
        disabled={disabled}
        onChange={(eventTypes) => update({ eventTypes })}
      />
    </>
  );
}
