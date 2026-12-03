import type { ResultDisplay } from "../../../chat/transcript/presentation.types";
import { getPathBaseName, getString } from "./toolCall";

/** Parsed memory search result row rendered in the expanded memory tool card. */
type MemorySearchMatch = {
  path: string;
  snippet: string;
  score: number;
};

/** Parses memory-search JSON output into structured matches when possible. */
export function parseMemorySearchMatches(resultText: string): MemorySearchMatch[] {
  if (!resultText.trim()) {
    return [];
  }

  try {
    const parsed = JSON.parse(resultText);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.flatMap((candidate) => {
      if (
        !candidate ||
        typeof candidate !== "object" ||
        typeof candidate.path !== "string" ||
        typeof candidate.snippet !== "string" ||
        typeof candidate.score !== "number"
      ) {
        return [];
      }

      return [
        {
          path: candidate.path,
          snippet: candidate.snippet,
          score: candidate.score,
        },
      ];
    });
  } catch {
    return [];
  }
}

const MEMORY_STORE_PREFIX = "Stored memory entry in ";

/** Reads where a memory_store call put its entry. */
export function parseMemoryStore(args: Readonly<Record<string, unknown>>, result: ResultDisplay | null) {
  const text = result?.text ?? "";
  const path =
    getString(result?.details, "path") ??
    (text.startsWith(MEMORY_STORE_PREFIX) ? text.slice(MEMORY_STORE_PREFIX.length).trim() : null);

  return {
    fileName: path ? getPathBaseName(path) : "MEMORY.md",
    section: getString(result?.details, "section") ?? getString(args, "section"),
  };
}
