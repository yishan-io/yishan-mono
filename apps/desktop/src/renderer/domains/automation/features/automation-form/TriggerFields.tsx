import { MenuItem, TextField, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import type { AutomationTriggerType } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useTriggerTypesQuery } from "../../hooks/useAutomations";
import { TRIGGER_CHOICES, TRIGGER_LABEL_KEYS, isKnownTrigger } from "../../triggers/triggerRules";
import { ScheduleFields } from "./ScheduleFields";
import type { CatchUp } from "./automationDraft";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

const CATCH_UP_OPTIONS: { value: CatchUp; labelKey: string }[] = [
  { value: "none", labelKey: "automation.form.catchUp.none" },
  { value: "latest", labelKey: "automation.form.catchUp.latest" },
];

/** The triggers to offer: those the daemon lists when it lists any, else all the form knows. */
function offeredTriggers(catalog: AutomationTriggerType[] | undefined) {
  if (!catalog || catalog.length === 0) return TRIGGER_CHOICES;
  return TRIGGER_CHOICES.filter((choice) => catalog.some((type) => type.type === choice.type));
}

/** What starts the automation: the trigger type, then its settings. */
export function TriggerFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update } = form;
  const catalog = useTriggerTypesQuery().data;
  const known = isKnownTrigger(draft.triggerSource, draft.triggerType);
  const offered = offeredTriggers(catalog);

  return (
    <>
      <FormField label={t("automation.form.trigger")}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            // With one trigger to offer, it is shown so the choice is visible, not editable.
            disabled={disabled || (known && offered.length < 2)}
            value={draft.triggerType}
            onChange={(event) => {
              const choice = TRIGGER_CHOICES.find((item) => item.type === event.target.value);
              if (choice) update({ triggerSource: choice.source, triggerType: choice.type });
            }}
            slotProps={{ select: { labelId } }}
          >
            {offered.map((choice) => (
              <MenuItem key={choice.type} value={choice.type}>
                {t(TRIGGER_LABEL_KEYS[choice.type] ?? "")}
              </MenuItem>
            ))}
            {known ? null : (
              <MenuItem value={draft.triggerType} disabled>
                {t("automation.trigger.unsupported", { name: draft.triggerType || draft.triggerSource })}
              </MenuItem>
            )}
          </TextField>
        )}
      </FormField>
      {known ? (
        <>
          <ScheduleFields form={form} disabled={disabled} />
          <FormField label={t("automation.form.catchUpLabel")}>
            {({ labelId }) => (
              <TextField
                select
                fullWidth
                disabled={disabled}
                value={draft.catchUp}
                onChange={(event) => update({ catchUp: event.target.value as CatchUp })}
                slotProps={{ select: { labelId } }}
              >
                {CATCH_UP_OPTIONS.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {t(option.labelKey)}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </FormField>
        </>
      ) : null}
      {known ? null : (
        <Typography variant="caption" color="textSecondary">
          {t("automation.form.unsupportedTrigger")}
        </Typography>
      )}
    </>
  );
}
