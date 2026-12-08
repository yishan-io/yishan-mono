import { describe, expect, it } from "vitest";

import { formatLastSeen, shortNodeId } from "@/nodes/nodes";

const NOW = Date.parse("2026-12-09T12:00:00Z");

describe("formatLastSeen", () => {
  it.each([
    ["2026-12-09T11:59:30Z", "just now"],
    ["2026-12-09T13:00:00Z", "just now"],
    ["2026-12-09T11:55:00Z", "5 min ago"],
    ["2026-12-09T09:00:00Z", "3 h ago"],
    ["2026-12-08T11:00:00Z", "1 day ago"],
    ["2026-12-06T12:00:00Z", "3 days ago"],
    ["not a time", "unknown"],
  ])("%s → %s", (lastSeenAt, expected) => {
    expect(formatLastSeen(lastSeenAt, NOW)).toBe(expected);
  });
});

describe("shortNodeId", () => {
  it("keeps the first eight characters", () => {
    expect(shortNodeId("0123456789abcdef")).toBe("01234567");
    expect(shortNodeId("abc")).toBe("abc");
  });
});
