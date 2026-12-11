const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** A day of the week, as the apps' texts name it. */
export type Weekday = (typeof WEEKDAYS)[number];

/** What a cron expression means in plain words; each app puts it in its own texts. `time` is "HH:MM". */
export type ScheduleDescription =
  | { kind: "hourly" }
  | { kind: "daily" | "weekdays"; time: string }
  | { kind: "weekly"; weekday: Weekday; time: string }
  | { kind: "custom" };

const CUSTOM: ScheduleDescription = { kind: "custom" };

/** Describes a 5-field cron expression; one with no simple description is "custom". */
export function describeSchedule(cronExpression: string): ScheduleDescription {
  const parts = cronExpression.trim().split(/\s+/);
  if (parts.length !== 5) return CUSTOM;
  const [minute = "", hour = "", dayOfMonth, month, dayOfWeek = ""] = parts;
  if (dayOfMonth !== "*" || month !== "*" || !/^\d+$/.test(minute)) return CUSTOM;
  if (hour === "*") return dayOfWeek === "*" ? { kind: "hourly" } : CUSTOM;
  if (!/^\d+$/.test(hour)) return CUSTOM;

  const time = `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
  if (dayOfWeek === "*") return { kind: "daily", time };
  if (dayOfWeek === "1-5") return { kind: "weekdays", time };
  // Cron counts Sunday as both 0 and 7.
  const weekday = /^[0-7]$/.test(dayOfWeek) ? WEEKDAYS[Number(dayOfWeek) % WEEKDAYS.length] : undefined;
  return weekday ? { kind: "weekly", weekday, time } : CUSTOM;
}
