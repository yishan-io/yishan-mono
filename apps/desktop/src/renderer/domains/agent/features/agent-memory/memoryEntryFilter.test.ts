import type { MemoryEntryView } from "@shared/contracts/generated/daemon";
import { describe, expect, it } from "vitest";
import { filterMemoryEntries } from "./memoryEntryFilter";

function entry(slug: string, updated: string, fields: Partial<MemoryEntryView> = {}): MemoryEntryView {
  return {
    slug,
    type: "decision",
    title: slug,
    created: "2026-01-01",
    updated,
    status: "active",
    pinned: false,
    body: "",
    ...fields,
  };
}

describe("filterMemoryEntries", () => {
  it("puts the most recently updated first, then the newest created, then by slug", () => {
    const entries = [
      entry("a", "2026-11-01"),
      entry("c", "2026-12-05"),
      entry("b", "2026-12-05", { created: "2026-12-01" }),
      entry("d", "2026-12-05"),
    ];
    expect(filterMemoryEntries(entries, "").map((e) => e.slug)).toEqual(["b", "c", "d", "a"]);
  });

  it("keeps the entries whose title, body, slug or source hold every word, ignoring case", () => {
    const entries = [
      entry("use-bun", "2026-12-01", { title: "Use Bun", body: "Run scripts with bun, not npm." }),
      entry("go-errors", "2026-12-02", { title: "Wrap errors", body: "Always %w.", source: "review of PR 12" }),
      entry("reply-in-chinese", "2026-12-03", { title: "Reply language" }),
    ];
    expect(filterMemoryEntries(entries, "  BUN scripts ").map((e) => e.slug)).toEqual(["use-bun"]);
    expect(filterMemoryEntries(entries, "pr 12").map((e) => e.slug)).toEqual(["go-errors"]);
    expect(filterMemoryEntries(entries, "chinese").map((e) => e.slug)).toEqual(["reply-in-chinese"]);
    expect(filterMemoryEntries(entries, "bun errors")).toEqual([]);
  });

  it("does not reorder the list it was given", () => {
    const entries = [entry("a", "2026-11-01"), entry("b", "2026-12-01")];
    filterMemoryEntries(entries, "");
    expect(entries.map((e) => e.slug)).toEqual(["a", "b"]);
  });
});
