import { MemorySearchToolCard } from "@renderer/ui/agent/tool-cards/MemorySearchToolCard";
import { useMemo } from "react";
import { extractResultText } from "./diff";
import { parseMemorySearchMatches } from "./memory";
import type { AgentToolCallCardProps } from "./summary";

/** A memory_search call with its matches parsed. */
export function MemorySearchToolCall({ result, isError, query }: AgentToolCallCardProps & { query: string }) {
  const output = extractResultText(result);
  const matches = useMemo(() => parseMemorySearchMatches(output), [output]);
  const count = typeof result?.details?.count === "number" ? result.details.count : null;

  return <MemorySearchToolCard query={query} count={count} matches={matches} output={output} isError={isError} />;
}
