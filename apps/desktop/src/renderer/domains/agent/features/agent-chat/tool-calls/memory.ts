import type { ResultDisplay } from "../../../chat/transcript/types";
import { getString } from "./toolCall";

/** One memory_search result, as the expanded card lists it. */
export type MemorySearchMatch = {
  key: string;
  label: string;
  snippet: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Labels a search result: an entry by scope and slug, a task document by its task, a document by path. */
function matchLabel(result: Record<string, unknown>): string | null {
  const path = getString(result, "path");
  switch (getString(result, "source")) {
    case "entry": {
      const where = `${getString(result, "scope") ?? ""}: ${getString(result, "slug") ?? ""}`;
      const title = getString(result, "title");
      return title ? `${where} — ${title}` : where;
    }
    case "task_context": {
      const task = getString(result, "taskTitle") ?? getString(result, "taskId");
      const document = getString(result, "documentType");
      return task && document ? `${task} · ${document}` : path;
    }
    default:
      return path;
  }
}

/** Reads the matches a memory_search call returned in its result details. */
export function parseMemorySearchMatches(details: ResultDisplay["details"] | undefined): MemorySearchMatch[] {
  const results = details?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((result, index) => {
    if (!isRecord(result)) return [];
    const label = matchLabel(result);
    if (!label) return [];
    return [{ key: `${index}:${label}`, label, snippet: getString(result, "snippet") ?? "" }];
  });
}

/** Reads what a memory_save call saved: the result's details, else its arguments. */
export function parseMemorySave(args: Readonly<Record<string, unknown>>, result: ResultDisplay | null) {
  const details = result?.details;
  return {
    title: getString(details, "title") ?? getString(args, "title") ?? "",
    scope: getString(details, "scope") ?? getString(args, "scope") ?? "project",
    type: getString(details, "type") ?? getString(args, "type"),
  };
}

/** Reads the title of the entry a memory_read call returned. */
export function parseMemoryReadTitle(result: ResultDisplay | null): string | null {
  return getString(result?.details, "title");
}
