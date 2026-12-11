import { Autocomplete, InputAdornment, MenuItem, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { VirtualizedListbox } from "@renderer/ui/common/VirtualizedListbox";
import { useTranslation } from "react-i18next";
import { LuClock3, LuGlobe } from "react-icons/lu";
import type { ScheduleType } from "../../schedule/scheduleRules";
import type { AutomationForm } from "./useAutomationForm";

/** IANA timezone names supported by the current JS runtime. */
const TIMEZONE_OPTIONS: string[] =
  typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];

const SCHEDULE_TYPE_OPTIONS: { value: ScheduleType; labelKey: string }[] = [
  { value: "daily", labelKey: "automation.form.scheduleTypes.daily" },
  { value: "weekly", labelKey: "automation.form.scheduleTypes.weekly" },
  { value: "weekday", labelKey: "automation.form.scheduleTypes.weekday" },
  { value: "hourly", labelKey: "automation.form.scheduleTypes.hourly" },
  { value: "custom", labelKey: "automation.form.scheduleTypes.custom" },
];

const WEEKDAY_OPTIONS = [
  { value: "1", labelKey: "automation.form.weekdays.monday" },
  { value: "2", labelKey: "automation.form.weekdays.tuesday" },
  { value: "3", labelKey: "automation.form.weekdays.wednesday" },
  { value: "4", labelKey: "automation.form.weekdays.thursday" },
  { value: "5", labelKey: "automation.form.weekdays.friday" },
  { value: "6", labelKey: "automation.form.weekdays.saturday" },
  { value: "0", labelKey: "automation.form.weekdays.sunday" },
];

const timeInputProps = { inputMode: "numeric", pattern: "[0-2][0-9]:[0-5][0-9]" };
const timezoneInputStyle = { marginLeft: 8 };
const nextRunTimeFormat: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
};

type Props = { form: AutomationForm; disabled: boolean };

/** When a schedule trigger fires, with a preview of the next occurrence. */
export function ScheduleFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update, cronDescription, nextRunEstimate } = form;
  const { scheduleType, scheduleTime, weeklyDay } = draft;

  const nextRun = nextRunEstimate
    ? t("automation.form.nextRunEstimate", {
        value: nextRunEstimate.toLocaleString(undefined, { ...nextRunTimeFormat, timeZone: draft.timezone || "UTC" }),
      })
    : t("automation.form.nextRunEstimateUnavailable");

  return (
    <>
      <FormField label={t("automation.form.quickSchedule")}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            disabled={disabled}
            value={scheduleType}
            onChange={(event) => update({ scheduleType: event.target.value as ScheduleType })}
            slotProps={{ select: { labelId } }}
          >
            {SCHEDULE_TYPE_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {t(option.labelKey)}
              </MenuItem>
            ))}
          </TextField>
        )}
      </FormField>
      {scheduleType === "weekly" ? (
        <FormField label={t("automation.form.weekday")}>
          {({ labelId }) => (
            <TextField
              select
              fullWidth
              disabled={disabled}
              value={weeklyDay}
              onChange={(event) => update({ weeklyDay: event.target.value })}
              slotProps={{ select: { labelId } }}
            >
              {WEEKDAY_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {t(option.labelKey)}
                </MenuItem>
              ))}
            </TextField>
          )}
        </FormField>
      ) : null}
      {scheduleType !== "custom" ? (
        <FormField label={t("automation.form.time")}>
          {({ id }) => (
            <TextField
              id={id}
              fullWidth
              disabled={disabled}
              type="text"
              value={scheduleTime}
              onChange={(event) => update({ scheduleTime: event.target.value })}
              placeholder="09:00"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <LuClock3 size={16} />
                    </InputAdornment>
                  ),
                },
                htmlInput: timeInputProps,
              }}
            />
          )}
        </FormField>
      ) : (
        <FormField label={t("automation.form.cronExpression")} help={cronDescription}>
          {({ id }) => (
            <TextField
              id={id}
              fullWidth
              disabled={disabled}
              value={draft.cronExpression}
              onChange={(event) => update({ cronExpression: event.target.value })}
              placeholder={t("automation.form.cronExpressionPlaceholder")}
            />
          )}
        </FormField>
      )}
      <FormField label={t("automation.form.timezone")} help={nextRun}>
        {({ id }) => (
          <Autocomplete
            id={id}
            options={TIMEZONE_OPTIONS}
            value={draft.timezone}
            onChange={(_, value) => update({ timezone: value ?? "UTC" })}
            disabled={disabled}
            autoHighlight
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder="UTC"
                slotProps={{
                  ...params.slotProps,
                  input: {
                    ...params.slotProps.input,
                    startAdornment: (
                      <>
                        <InputAdornment position="start">
                          <LuGlobe size={16} style={timezoneInputStyle} />
                        </InputAdornment>
                        {params.slotProps.input.startAdornment}
                      </>
                    ),
                  },
                }}
              />
            )}
            slotProps={{ listbox: { component: VirtualizedListbox } }}
          />
        )}
      </FormField>
    </>
  );
}
