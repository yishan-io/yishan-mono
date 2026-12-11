import { MenuItem, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import type { AutomationTriggerType } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import type { IconType } from "react-icons";
import { LuCalendarClock, LuWebhook } from "react-icons/lu";
import { useTriggerTypesQuery } from "../../hooks/useAutomations";
import { TRIGGER_CHOICES, TRIGGER_LABEL_KEYS, type TriggerSource, isKnownTrigger } from "../../triggers/triggerRules";
import { ScheduleFields } from "./ScheduleFields";
import { WebhookFields } from "./WebhookFields";
import { type CatchUp, triggerChange } from "./automationDraft";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

const TRIGGER_ICONS: Record<TriggerSource, IconType> = { schedule: LuCalendarClock, webhook: LuWebhook };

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
  const { draft, update, isEdit } = form;
  const catalog = useTriggerTypesQuery().data;
  const known = isKnownTrigger(draft.triggerSource, draft.triggerType);
  const offered = offeredTriggers(catalog);

  return (
    <>
      {known ? (
        <ToggleButtonGroup
          fullWidth
          exclusive
          size="small"
          aria-label={t("automation.form.trigger")}
          // An automation keeps its kind of trigger. With one trigger to offer, it is shown, not editable.
          disabled={disabled || isEdit || offered.length < 2}
          value={draft.triggerType}
          onChange={(_event, type: string | null) => {
            const choice = TRIGGER_CHOICES.find((item) => item.type === type);
            if (choice) update(triggerChange(draft, choice));
          }}
          sx={{ "& .MuiToggleButton-root": { gap: 1 } }}
        >
          {offered.map((choice) => {
            const Icon = TRIGGER_ICONS[choice.source];
            return (
              <ToggleButton key={choice.type} value={choice.type}>
                <Icon size={14} />
                {t(TRIGGER_LABEL_KEYS[choice.type] ?? "")}
              </ToggleButton>
            );
          })}
        </ToggleButtonGroup>
      ) : (
        <Typography variant="body2">
          {t("automation.trigger.unsupported", { name: draft.triggerType || draft.triggerSource })}
        </Typography>
      )}
      {draft.triggerSource === "schedule" ? <ScheduleTriggerFields form={form} disabled={disabled} /> : null}
      {draft.triggerSource === "webhook" ? <WebhookFields form={form} disabled={disabled} /> : null}
      {known ? null : (
        <Typography variant="caption" color="textSecondary">
          {t("automation.form.unsupportedTrigger")}
        </Typography>
      )}
    </>
  );
}

/** A schedule: when it fires, and what happens to the occurrences it missed. */
function ScheduleTriggerFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update } = form;
  return (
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
  );
}
