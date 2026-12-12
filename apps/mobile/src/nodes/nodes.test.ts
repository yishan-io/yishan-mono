import { describe, expect, it } from "vitest";

import { i18n } from "@/i18n/i18n";
import { canForgetNode, formatLastSeen, shortNodeId } from "@/nodes/nodes";

const t = i18n.getFixedT("en");

const NOW = Date.parse("2026-12-09T12:00:00Z");

describe("formatLastSeen", () => {
  it.each([
    ["2026-12-09T11:59:30Z", "just now"],
    ["2026-12-09T13:00:00Z", "just now"],
    ["2026-12-09T11:55:00Z", "5m ago"],
    ["2026-12-09T09:00:00Z", "3h ago"],
    ["2026-12-08T11:00:00Z", "1d ago"],
    ["2026-12-06T12:00:00Z", "3d ago"],
    ["not a time", "unknown"],
  ])("%s → %s", (lastSeenAt, expected) => {
    expect(formatLastSeen(lastSeenAt, NOW, t)).toBe(expected);
  });

  it("speaks Chinese when chosen", () => {
    expect(formatLastSeen("2026-12-09T11:55:00Z", NOW, i18n.getFixedT("zh"))).toBe("5 分钟前");
  });
});

describe("shortNodeId", () => {
  it("keeps the first eight characters", () => {
    expect(shortNodeId("0123456789abcdef")).toBe("01234567");
    expect(shortNodeId("abc")).toBe("abc");
  });
});

describe("canForgetNode", () => {
  it.each([
    [false, true],
    [true, false],
  ])("online %s → %s", (online, expected) => {
    expect(canForgetNode({ nodeId: "n1", online, daemonVersion: null, lastSeenAt: "" })).toBe(expected);
  });
});
