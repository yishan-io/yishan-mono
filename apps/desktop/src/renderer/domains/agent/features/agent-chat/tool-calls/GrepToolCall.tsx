import { GrepToolCard } from "@renderer/ui/agent/tool-cards/GrepToolCard";
import { useMemo } from "react";
import { extractResultText, getPathBaseName } from "./diff";
import { openGrepFileMatch, parseGrepMatchLines } from "./grep";
import type { AgentToolCallCardProps } from "./summary";

/** A grep call whose matches open in the workspace. */
export function GrepToolCall({
  toolCall,
  result,
  workspacePath,
  isError,
  pattern,
}: AgentToolCallCardProps & { pattern: string }) {
  const path = typeof toolCall.arguments.path === "string" ? toolCall.arguments.path : null;
  const output = extractResultText(result);
  const matches = useMemo(() => parseGrepMatchLines(output, path), [output, path]);

  return (
    <GrepToolCard
      pattern={pattern}
      scope={path ? getPathBaseName(path) : null}
      matches={matches}
      output={output}
      isError={isError}
      onOpenMatch={workspacePath ? (match) => openGrepFileMatch(match.filePath, workspacePath) : undefined}
    />
  );
}
