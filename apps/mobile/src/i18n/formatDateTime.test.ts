import { describe, expect, it } from "vitest";

import { formatDateTime } from "@/i18n/formatDateTime";

describe("formatDateTime", () => {
  it("shows the date in the app's language", () => {
    const noon = new Date(2026, 11, 12, 12, 5).toISOString();
    expect(formatDateTime(noon, "en")).toMatch(/Dec 12.*12:05/);
    expect(formatDateTime(noon, "zh")).toMatch(/12月12日.*12:05/);
  });

  it("returns text that is no date unchanged", () => {
    expect(formatDateTime("soon", "en")).toBe("soon");
  });
});
