import { Autocomplete, InputAdornment, MenuItem, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { VirtualizedListbox } from "@renderer/ui/common/VirtualizedListbox";
import { useTranslation } from "react-i18next";
import { LuClock3, LuGlobe } from "react-icons/lu";
import type { ScheduleType } from "../../schedule/scheduledJobScheduleRules";
import type { JobForm } from "./useJobForm";

/** IANA timezone names supported by the current JS runtime. */
const TIMEZONE_OPTIONS: string[] =
  typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];

const SCHEDULE_TYPE_OPTIONS: { value: ScheduleType; labelKey: string }[] = [
  { value: "daily", labelKey: "scheduledJob.form.scheduleTypes.daily" },
  { value: "weekly", labelKey: "scheduledJob.form.scheduleTypes.weekly" },
  { value: "weekday", labelKey: "scheduledJob.form.scheduleTypes.weekday" },
  { value: "hourly", labelKey: "scheduledJob.form.scheduleTypes.hourly" },
  { value: "custom", labelKey: "scheduledJob.form.scheduleTypes.custom" },
];

const WEEKDAY_OPTIONS = [
  { value: "1", labelKey: "scheduledJob.form.weekdays.monday" },
  { value: "2", labelKey: "scheduledJob.form.weekdays.tuesday" },
  { value: "3", labelKey: "scheduledJob.form.weekdays.wednesday" },
  { value: "4", labelKey: "scheduledJob.form.weekdays.thursday" },
  { value: "5", labelKey: "scheduledJob.form.weekdays.friday" },
  { value: "6", labelKey: "scheduledJob.form.weekdays.saturday" },
  { value: "0", labelKey: "scheduledJob.form.weekdays.sunday" },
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

type Props = { form: JobForm; disabled: boolean };

/** When a scheduled job runs, with a preview of the next run. */
export function ScheduleFields({ form, disabled }: Props) {
  const { t } = useTranslation();
  const { draft, update, cronDescription, nextRunEstimate } = form;
  const { scheduleType, scheduleTime, weeklyDay } = draft;

  const nextRun = nextRunEstimate
    ? t("scheduledJob.form.nextRunEstimate", {
        value: nextRunEstimate.toLocaleString(undefined, { ...nextRunTimeFormat, timeZone: draft.timezone || "UTC" }),
      })
    : t("scheduledJob.form.nextRunEstimateUnavailable");

  return (
    <>
      <FormField label={t("scheduledJob.form.quickSchedule")}>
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
        <FormField label={t("scheduledJob.form.weekday")}>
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
        <FormField label={t("scheduledJob.form.time")}>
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
        <FormField label={t("scheduledJob.form.cronExpression")} help={cronDescription}>
          {({ id }) => (
            <TextField
              id={id}
              fullWidth
              disabled={disabled}
              value={draft.cronExpression}
              onChange={(event) => update({ cronExpression: event.target.value })}
              placeholder={t("scheduledJob.form.cronExpressionPlaceholder")}
            />
          )}
        </FormField>
      )}
      <FormField label={t("scheduledJob.form.timezone")} help={nextRun}>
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
