import type { SubscriptionUsageSnapshot } from "@shared/contracts/generated/daemon";
import { describe, expect, it } from "vitest";
import { replaceSnapshot } from "./subscriptionUsageQueries";

const claude: SubscriptionUsageSnapshot = { family: "anthropic", windows: [], status: "ok" };
const codex: SubscriptionUsageSnapshot = { family: "openai", windows: [], status: "ok" };

describe("replaceSnapshot", () => {
  it("replaces the family's snapshot in place", () => {
    const changed = { ...claude, status: "failed" };
    expect(replaceSnapshot([claude, codex], changed)).toEqual([changed, codex]);
  });

  it("adds a family it has not seen", () => {
    expect(replaceSnapshot(undefined, codex)).toEqual([codex]);
  });
});
