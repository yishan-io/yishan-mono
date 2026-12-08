import type { TFunction } from "i18next";

/** How long ago something happened, such as "2h ago"; the date when that is over a week. */
export function formatTimeAgo(timestamp: string, t: TFunction): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";

  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return t("common.time.now");
  if (minutes < 60) return t("common.time.minutesAgo", { value: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("common.time.hoursAgo", { value: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t("common.time.daysAgo", { value: days });
  return date.toLocaleDateString();
}
