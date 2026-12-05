import type { MemoryEntryView } from "@shared/contracts/generated/daemon";

/**
 * The entries that match a search, newest first: by updated date, then created date, then slug. The search
 * is case-insensitive and needs every word somewhere in the title, body, slug or source.
 */
export function filterMemoryEntries(entries: readonly MemoryEntryView[], search: string): MemoryEntryView[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = words.length === 0 ? [...entries] : entries.filter((entry) => matches(entry, words));
  return matching.sort(
    (a, b) => b.updated.localeCompare(a.updated) || b.created.localeCompare(a.created) || a.slug.localeCompare(b.slug),
  );
}

function matches(entry: MemoryEntryView, words: string[]): boolean {
  const text = [entry.title, entry.body, entry.slug, entry.source ?? ""].join("\n").toLowerCase();
  return words.every((word) => text.includes(word));
}
