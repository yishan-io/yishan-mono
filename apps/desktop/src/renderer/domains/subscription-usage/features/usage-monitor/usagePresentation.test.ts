import type { SubscriptionUsageSnapshot, SubscriptionUsageWindow } from "@shared/contracts/generated/daemon";
import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import {
  formatAmount,
  formatPlan,
  formatReset,
  headlinePercent,
  showsOnButton,
  usageLevel,
  visibleSnapshots,
} from "./usagePresentation";

const NOW = Date.parse("2026-12-08T10:00:00Z");
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

function window(usedPercent: number, resetsAt?: string): SubscriptionUsageWindow {
  return { kind: "session", usedPercent, resetsAt };
}

function snapshot(family: string, windows: SubscriptionUsageWindow[]): SubscriptionUsageSnapshot {
  return { family, windows, status: "ok" };
}

describe("visibleSnapshots", () => {
  it("keeps known families with windows, Claude first", () => {
    const visible = visibleSnapshots([
      snapshot("openai", [window(5)]),
      snapshot("anthropic", [window(10)]),
      snapshot("other", [window(1)]),
      { ...snapshot("anthropic", []), status: "unavailable" },
    ]);
    expect(visible.map((item) => item.family)).toEqual(["anthropic", "openai"]);
  });

  it("drops a family that never had windows", () => {
    expect(visibleSnapshots([{ ...snapshot("openai", []), status: "not-signed-in" }])).toEqual([]);
  });

  it("keeps a balance without windows, after the subscriptions", () => {
    const visible = visibleSnapshots([balance(true), snapshot("anthropic", [window(10)])]);
    expect(visible.map((item) => item.family)).toEqual(["anthropic", "deepseek"]);
  });
});

function balance(available: boolean): SubscriptionUsageSnapshot {
  return {
    family: "deepseek",
    windows: [],
    status: "ok",
    balance: { available, currencies: [{ currency: "CNY", total: "110", granted: "10", toppedUp: "100" }] },
  };
}

describe("showsOnButton", () => {
  it("shows a balance only once it is used up, unless it is all there is", () => {
    const claude = snapshot("anthropic", [window(10)]);
    expect(showsOnButton(claude, [claude, balance(true)])).toBe(true);
    expect(showsOnButton(balance(true), [claude, balance(true)])).toBe(false);
    expect(showsOnButton(balance(false), [claude, balance(false)])).toBe(true);
    expect(showsOnButton(balance(true), [balance(true)])).toBe(true);
  });
});

describe("formatAmount", () => {
  it("formats in the currency, falling back to the daemon's text", () => {
    expect(formatAmount("110", "CNY", "en")).toBe("CN¥110.00");
    expect(formatAmount("3.1", "USD", "en")).toBe("$3.10");
    expect(formatAmount("n/a", "USD", "en")).toBe("n/a USD");
    expect(formatAmount("2", "XX1", "en")).toBe("2.00 XX1");
  });
});

describe("headlinePercent", () => {
  it("is the fullest window that has not started over", () => {
    const item = snapshot("anthropic", [
      window(95, "2026-12-08T09:00:00Z"), // reset an hour ago
      window(40, "2026-12-08T12:00:00Z"),
      window(20),
    ]);
    expect(headlinePercent(item, NOW)).toBe(40);
  });
});

describe("formatPlan", () => {
  it("reads the daemon's plan names", () => {
    expect(["max_5x", "plus", "pro"].map(formatPlan)).toEqual(["Max 5x", "Plus", "Pro"]);
  });
});

describe("usageLevel", () => {
  it("warns from 80% and errs from 100%", () => {
    expect([79, 80, 100].map(usageLevel)).toEqual(["normal", "warning", "error"]);
  });
});

describe("formatReset", () => {
  it("counts down within a day", () => {
    expect(formatReset(window(1, "2026-12-08T12:15:00Z"), NOW, t, "en")).toBe(
      'subscriptionUsage.reset.in {"duration":"subscriptionUsage.duration.hoursMinutes {\\"hours\\":2,\\"minutes\\":15}"}',
    );
  });

  it("says a window that started over was reset", () => {
    expect(formatReset(window(1, "2026-12-08T09:59:00Z"), NOW, t, "en")).toBe("subscriptionUsage.reset.done");
  });

  it("gives the weekday and time within a week", () => {
    expect(formatReset(window(1, "2026-12-12T15:00:00Z"), NOW, t, "en")).toMatch(
      /^subscriptionUsage\.reset\.at \{"date":"(Sat|Sun) \d{1,2}:00/,
    );
  });

  it("gives only the date further out", () => {
    expect(formatReset(window(1, "2026-12-20T12:00:00Z"), NOW, t, "en")).toMatch(
      /^subscriptionUsage\.reset\.at \{"date":"Dec (20|21)"/,
    );
  });
});
