import { MenuItem, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { ScheduleFields } from "./ScheduleFields";
import type { CatchUp } from "./automationDraft";
import type { AutomationForm } from "./useAutomationForm";

type Props = { form: AutomationForm; disabled: boolean };

/** The trigger types the form can set up; others appear here as the hub learns new sources. */
const TRIGGER_OPTIONS = [{ value: "schedule", labelKey: "automation.trigger.schedule" }] as const;

const CATCH_UP_OPTIONS: { value: CatchUp; labelKey: string }[] = [
  { value: "none", labelKey: "automation.form.catchUp.none" },
  { value: "latest", labelKey: "automation.form.catchUp.latest" },
];

/** What starts the automation: the trigger type, then its settings. */
export function TriggerFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update } = form;

  return (
    <>
      <FormField label={t("automation.form.trigger")}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            // The schedule is the only trigger yet: shown so the choice is visible, not editable.
            disabled={disabled || TRIGGER_OPTIONS.length < 2}
            value="schedule"
            slotProps={{ select: { labelId } }}
          >
            {TRIGGER_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {t(option.labelKey)}
              </MenuItem>
            ))}
          </TextField>
        )}
      </FormField>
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
