const DATE_TIME: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" };

/** A moment as a short date and time in the phone's time zone; text that is no date comes back as it is. */
export function formatDateTime(isoDate: string, language: string): string {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? isoDate : date.toLocaleString(language, DATE_TIME);
}
