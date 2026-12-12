import type { TFunction } from "i18next";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How long ago a moment (Unix milliseconds) was, as the desktop's `common.time` words ("just now", "5m ago", "2d ago"). */
export function formatTimeAgo(at: number, now: number, t: TFunction): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < MINUTE_MS) return t("common.time.justNow");
  if (elapsed < HOUR_MS) return t("common.time.minutesAgo", { value: Math.floor(elapsed / MINUTE_MS) });
  if (elapsed < DAY_MS) return t("common.time.hoursAgo", { value: Math.floor(elapsed / HOUR_MS) });
  return t("common.time.daysAgo", { value: Math.floor(elapsed / DAY_MS) });
}
