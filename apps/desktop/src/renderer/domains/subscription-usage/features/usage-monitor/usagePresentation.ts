import type {
  SubscriptionUsageCurrencyBalance,
  SubscriptionUsageSnapshot,
  SubscriptionUsageWindow,
} from "@shared/contracts/generated/daemon";
import type { AgentKind } from "@yishan-io/core";
import type { TFunction } from "i18next";

/** The families the monitor shows, in its order, with the agent whose icon stands for each. */
const FAMILY_AGENTS: ReadonlyArray<readonly [family: string, agent: AgentKind | undefined]> = [
  ["anthropic", "claude"],
  ["openai", "codex"],
  // A pay-as-you-go account: a balance, no windows; its icon is the provider's mark.
  ["deepseek", undefined],
];

export type UsageLevel = "normal" | "warning" | "error";

const WARNING_PERCENT = 80;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** The agent whose icon stands for a family. */
export function familyAgent(family: string): AgentKind | undefined {
  return FAMILY_AGENTS.find(([known]) => known === family)?.[1];
}

/** The snapshots worth showing: known families that have read windows or a balance, in a fixed order. */
export function visibleSnapshots(snapshots: SubscriptionUsageSnapshot[] | undefined): SubscriptionUsageSnapshot[] {
  if (!snapshots) return [];
  return FAMILY_AGENTS.flatMap(([family]) =>
    snapshots.filter(
      (snapshot) => snapshot.family === family && ((snapshot.windows?.length ?? 0) > 0 || snapshot.balance != null),
    ),
  );
}

/**
 * Whether a snapshot gets a place on the title bar button: a subscription always; a balance only once it is used
 * up, or when nothing else would open the details.
 */
export function showsOnButton(snapshot: SubscriptionUsageSnapshot, visible: SubscriptionUsageSnapshot[]): boolean {
  if (!snapshot.balance) return true;
  return !snapshot.balance.available || visible.every((other) => other.balance);
}

/** A balance amount in its currency ("¥110.00", "$3.10"); the daemon's text when it is not a number. */
export function formatAmount(amount: string, currency: string, language: string): string {
  const value = Number(amount);
  if (amount.trim() === "" || !Number.isFinite(value)) return `${amount} ${currency}`.trim();
  try {
    return new Intl.NumberFormat(language, { style: "currency", currency }).format(value);
  } catch {
    // Not an ISO 4217 code.
    return `${value.toFixed(2)} ${currency}`;
  }
}

/** One currency's balance for reading: its total and how much of it was granted or topped up. */
export function formatCurrencyBalance(balance: SubscriptionUsageCurrencyBalance, language: string) {
  return {
    total: formatAmount(balance.total, balance.currency, language),
    granted: formatAmount(balance.granted, balance.currency, language),
    toppedUp: formatAmount(balance.toppedUp, balance.currency, language),
  };
}

/** Whether a window has started over since it was read, so its percentage no longer holds. */
export function isWindowReset(window: SubscriptionUsageWindow, now: number): boolean {
  if (!window.resetsAt) return false;
  const resetsAt = Date.parse(window.resetsAt);
  return !Number.isNaN(resetsAt) && resetsAt <= now;
}

/** The share of the window used now: none once it has started over. */
export function currentPercent(window: SubscriptionUsageWindow, now: number): number {
  return isWindowReset(window, now) ? 0 : window.usedPercent;
}

/** The fullest window of a snapshot, which decides when the subscription runs out. */
export function headlinePercent(snapshot: SubscriptionUsageSnapshot, now: number): number {
  return Math.max(0, ...(snapshot.windows ?? []).map((window) => currentPercent(window, now)));
}

export function usageLevel(percent: number): UsageLevel {
  if (percent >= 100) return "error";
  if (percent >= WARNING_PERCENT) return "warning";
  return "normal";
}

/** The palette color for a level, for `sx`. */
export function usageLevelColor(level: UsageLevel): string {
  if (level === "error") return "error.main";
  if (level === "warning") return "warning.main";
  return "inherit";
}

/** A plan as the daemon reports it (max_5x, plus) for reading: "Max 5x", "Plus". */
export function formatPlan(plan: string): string {
  return plan
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function formatPercent(percent: number): string {
  return `${Math.round(percent)}%`;
}

export function windowLabel(window: SubscriptionUsageWindow, t: TFunction): string {
  if (window.kind === "session") return t("subscriptionUsage.windows.session");
  if (window.model) return t("subscriptionUsage.windows.weeklyModel", { model: window.model });
  return t("subscriptionUsage.windows.weekly");
}

/** When a window starts over: a countdown within a day, the weekday and time within a week, else the date. */
export function formatReset(window: SubscriptionUsageWindow, now: number, t: TFunction, language: string): string {
  if (!window.resetsAt) return "";
  const resetsAt = Date.parse(window.resetsAt);
  if (Number.isNaN(resetsAt)) return "";
  const remaining = resetsAt - now;
  if (remaining <= 0) return t("subscriptionUsage.reset.done");
  if (remaining < DAY_MS) {
    const minutes = Math.max(1, Math.ceil(remaining / 60_000));
    const hours = Math.floor(minutes / 60);
    const duration =
      hours > 0
        ? t("subscriptionUsage.duration.hoursMinutes", { hours, minutes: minutes % 60 })
        : t("subscriptionUsage.duration.minutes", { minutes });
    return t("subscriptionUsage.reset.in", { duration });
  }
  // Within a week the weekday is enough ("Mon 3:00 PM"); weekly windows never reach further.
  const options: Intl.DateTimeFormatOptions =
    remaining < WEEK_MS ? { weekday: "short", hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" };
  const date = new Intl.DateTimeFormat(language, options).format(resetsAt);
  return t("subscriptionUsage.reset.at", { date });
}
