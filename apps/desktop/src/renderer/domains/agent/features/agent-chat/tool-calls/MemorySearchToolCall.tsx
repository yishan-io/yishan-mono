import { MemorySearchToolCard } from "@renderer/ui/agent/tool-cards/MemorySearchToolCard";
import { useMemo } from "react";
import { parseMemorySearchMatches } from "./memory";
import type { AgentToolCallCardProps } from "./toolCall";

/** A memory_search call with its matches parsed. */
export function MemorySearchToolCall({
  result,
  isError,
  query,
  action,
}: AgentToolCallCardProps & { query: string; action?: string }) {
  const output = result?.text ?? "";
  const details = result?.details;
  const matches = useMemo(() => parseMemorySearchMatches(details), [details]);
  const count = Array.isArray(details?.results) ? details.results.length : null;

  return (
    <MemorySearchToolCard
      action={action}
      query={query}
      count={count}
      matches={matches}
      output={output}
      isError={isError}
    />
  );
}
